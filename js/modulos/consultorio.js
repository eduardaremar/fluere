/* =========================================================
   Fluere · módulo Financeiro do consultório
   Regras, cálculos e formulários. A tela Dinheiro → Consultório
   e o Resumo geral usam as funções daqui.

   IMPORTANTE: nenhum valor pessoal fica escrito no código (ele
   é público no GitHub). Percentuais, aluguel, preços e custos
   são preenchidos pela Eduarda e ficam no cofre, embaralhados.

   Regras (configuração "regrasConsultorio"), guardadas por mês:
     { porMes: { 'AAAA-MM': {
         pctCampoLargo, aluguelCuritiba, pctImposto, meta,
         precos: { avulsa, tri, sem }, consultas: { tri, sem },
         custos: [{ nome, valor, tipo: 'mensal' | 'anual' }] } } }
     Cada mês usa a regra mais recente até ele: mudar a regra
     não altera os meses anteriores.

   Atendimento (coleção "atendimentos"):
     { data, paciente, local, tipo, valorTabela, valor, motivoDesconto,
       forma, recorrente, parcelas: [{ n, valor, pago, pagoEm, mes: 'AAAA-MM' }], nota }
     Cada PARCELA conta no mês dela (bruto, repasse e imposto): o que é pago de uma
     vez conta no mês da venda; o parcelado conta uma parte em cada mês (campo "mes"
     da parcela). Parcelas não pagas aparecem como "a receber".

   Contas do mês (configuração "consultorio-AAAA-MM"):
     { pagos: { repasse: true, aluguel: true, imposto: true, 'custo:Contadora': true } }
   ========================================================= */

import * as dados from '../nucleo/dados.js';
import * as avisos from '../nucleo/avisos.js';
import * as S from './gastos.js';
import { abrirFolha, fecharFolha, toast, confirmar } from '../nucleo/ui.js';
import { esc, brl, r2, lerValor, isoDia, isoMes, mesPorExtenso, somarMeses, normal } from '../nucleo/util.js';

const COL = 'atendimentos';

export const LOCAIS = [
  { id: 'curitiba', nome: 'Curitiba', cor: 'var(--g1)' },
  { id: 'campolargo', nome: 'Campo Largo', cor: 'var(--g7)' },
  { id: 'online', nome: 'Online', cor: 'var(--g5)' },
];
export const TIPOS = [
  { id: 'avulsa', nome: 'Consulta avulsa', curto: 'Avulsa', cor: 'var(--g4)' },
  { id: 'tri', nome: 'Acompanhamento 3 meses', curto: '3 meses', cor: 'var(--g5)' },
  { id: 'sem', nome: 'Acompanhamento 6 meses', curto: '6 meses', cor: 'var(--g6)' },
  { id: 'outro', nome: 'Outro', curto: 'Outro', cor: 'var(--g7)' },
];
export const FORMAS = [
  { id: 'pix', nome: 'Pix' },
  { id: 'link', nome: 'Link de pagamento' },
  { id: 'dinheiro', nome: 'Dinheiro' },
  { id: 'transferencia', nome: 'Transferência' },
];
const nomeDe = (lista, id) => lista.find((x) => x.id === id)?.nome ?? id;
export const nomeLocal = (id) => nomeDe(LOCAIS, id);
export const nomeTipo = (id) => nomeDe(TIPOS, id);
export const nomeForma = (id) => nomeDe(FORMAS, id);

/** 1234.5 → "1234,50" (para preencher campos de valor) */
const numBR = (v) => (v == null || v === '' ? '' : r2(v).toFixed(2).replace('.', ','));

/* =========================================================
   REGRAS
   ========================================================= */

const regrasGuardadas = () => dados.config('regrasConsultorio')?.porMes ?? {};
export const temRegras = () => Object.keys(regrasGuardadas()).length > 0;

/** A regra que vale num mês (a mais recente definida até ele). */
export function regras(ym = isoMes()) {
  const porMes = regrasGuardadas();
  const chaves = Object.keys(porMes).filter((k) => k <= ym).sort();
  const r = chaves.length ? porMes[chaves.at(-1)] : (Object.keys(porMes).sort().map((k) => porMes[k])[0] ?? null);
  return {
    pctCampoLargo: Number(r?.pctCampoLargo) || 0,
    aluguelCuritiba: Number(r?.aluguelCuritiba) || 0,
    pctImposto: Number(r?.pctImposto) || 0,
    meta: Number(r?.meta) || 0,
    precos: { avulsa: 0, tri: 0, sem: 0, ...(r?.precos || {}) },
    consultas: { avulsa: 1, tri: 3, sem: 4, ...(r?.consultas || {}) },
    custos: Array.isArray(r?.custos) ? r.custos : [],
  };
}

const custoMensal = (c) => (c.tipo === 'anual' ? (Number(c.valor) || 0) / 12 : Number(c.valor) || 0);

/* =========================================================
   CÁLCULOS DO MÊS
   ========================================================= */

export const todos = () => dados.lista(COL);
export const doMes = (ym) => todos().filter((a) => String(a.data).slice(0, 7) === ym)
  .sort((a, b) => (b.data || '').localeCompare(a.data || '') || (b.criadoEm || 0) - (a.criadoEm || 0));

export const aReceberDe = (a) => r2((a.parcelas || []).filter((p) => !p.pago).reduce((s, p) => s + (Number(p.valor) || 0), 0));
const recebidoDe = (a) => r2((a.parcelas || []).filter((p) => p.pago).reduce((s, p) => s + (Number(p.valor) || 0), 0));

/** As parcelas de uma venda (uma venda sem parcelas conta como uma parcela só). */
export const parcelasDe = (a) => (a.parcelas?.length ? a.parcelas : [{ n: 1, valor: Number(a.valor) || 0, pago: false }]);

/** Mês em que a parcela conta. As antigas, sem "mes", seguem mês a mês a partir da venda. */
export const mesDaParcela = (a, p, i) => p.mes || somarMeses(String(a.data).slice(0, 7), i);

/** As parcelas que caem num mês: [{ a, p, i, valor }], da venda mais nova para a mais antiga. */
export function parcelasDoMes(ym) {
  const lista = [];
  for (const a of todos()) parcelasDe(a).forEach((p, i) => { if (mesDaParcela(a, p, i) === ym) lista.push({ a, p, i, valor: Number(p.valor) || 0 }); });
  return lista.sort((x, y) => (y.a.data || '').localeCompare(x.a.data || '') || (y.a.criadoEm || 0) - (x.a.criadoEm || 0) || x.i - y.i);
}

/**
 * Tudo que o painel do mês precisa.
 * Cada PARCELA conta no mês dela: uma venda paga de uma vez conta no mês da venda;
 * uma venda parcelada em 3 vezes conta 1/3 em cada mês.
 */
export function calcular(ym) {
  const R = regras(ym);
  const itens = parcelasDoMes(ym);
  const L = [...new Map(itens.map((x) => [x.a.id, x.a])).values()]; // as vendas que têm parcela neste mês
  const soma = (lista) => r2(lista.reduce((s, x) => s + x.valor, 0));
  const qtd = (lista) => new Set(lista.map((x) => x.a.id)).size;
  const bruto = soma(itens);
  const porLocal = LOCAIS.map((l) => { const it = itens.filter((x) => x.a.local === l.id); return { ...l, rotulo: l.nome, valor: soma(it), qtd: qtd(it) }; });
  const porTipo = TIPOS.map((t) => { const it = itens.filter((x) => x.a.tipo === t.id); return { ...t, rotulo: t.nome, valor: soma(it), qtd: qtd(it) }; });
  const brutoCL = porLocal.find((l) => l.id === 'campolargo').valor;
  const brutoCWB = porLocal.find((l) => l.id === 'curitiba').valor;

  const repasse = r2((brutoCL * R.pctCampoLargo) / 100);
  const aluguel = r2(R.aluguelCuritiba);
  const imposto = r2((bruto * R.pctImposto) / 100);
  // custos fixos = contas fixas do CNPJ (Gastos) + os que ainda estiverem nas regras (antes da unificação)
  const custos = [
    ...R.custos.map((c) => ({ ...c, mensal: r2(custoMensal(c)) })),
    ...S.fixasCNPJ(ym).map((f) => ({ nome: f.nome, valor: f.valor, tipo: 'mensal', mensal: r2(f.valor), fixaId: f.id })),
  ];
  const totalCustos = r2(custos.reduce((s, c) => s + c.mensal, 0));
  const liquido = r2(bruto - repasse - aluguel - imposto - totalCustos);

  // Contas do mês (para marcar como pagas)
  const pagos = dados.config(`consultorio-${ym}`)?.pagos ?? {};
  const contas = [
    { id: 'repasse', nome: `Repasse Campo Largo (${String(R.pctCampoLargo).replace('.', ',')}%)`, valor: repasse },
    { id: 'aluguel', nome: 'Aluguel Curitiba', valor: aluguel },
    { id: 'imposto', nome: `Imposto / DAS (${String(R.pctImposto).replace('.', ',')}%)`, valor: imposto },
    ...custos.map((c) => ({ id: c.fixaId ? `fixa:${c.fixaId}` : `custo:${c.nome}`, nome: c.tipo === 'anual' ? `${c.nome} (1/12 do anual)` : c.nome, valor: c.mensal, daFixa: !!c.fixaId })),
  ].filter((c) => c.valor > 0).map((c) => ({ ...c, pago: c.daFixa ? !!S.fixasPagas(ym)[c.id.slice(6)] : !!pagos[c.id] }));

  return {
    ym, R, L, itens, bruto, porLocal, porTipo, brutoCL, brutoCWB,
    repasse, aluguel, imposto, custos, totalCustos, liquido, contas,
    aReceber: soma(itens.filter((x) => !x.p.pago)),
    recebido: soma(itens.filter((x) => x.p.pago)),
    atendimentos: L.length,
    metaPct: R.meta > 0 ? (bruto / R.meta) * 100 : null,
  };
}

/** Tudo que ainda não foi pago, de qualquer mês. */
export function pendentes() {
  return todos().filter((a) => aReceberDe(a) > 0).sort((a, b) => (a.data || '').localeCompare(b.data || ''));
}

export async function alternarConta(ym, id) {
  if (id.startsWith('fixa:')) { await S.alternarFixaPaga(ym, id.slice(5)); return; } // conta fixa do CNPJ: o "pago" é o mesmo de Gastos
  const atual = dados.config(`consultorio-${ym}`)?.pagos ?? {};
  await dados.salvaConfig(`consultorio-${ym}`, { pagos: { ...atual, [id]: !atual[id] } });
}

/** Marca a próxima parcela não paga como recebida (ou desfaz, se todas estiverem pagas). */
export async function alternarRecebido(a, indice) {
  const parcelas = parcelasDe(a).map((p) => ({ ...p }));
  if (indice != null && parcelas[indice]) { // uma parcela específica (a do mês que você está vendo)
    const p = parcelas[indice];
    p.pago = !p.pago; p.pagoEm = p.pago ? isoDia() : null;
    await dados.salva(COL, { ...a, parcelas });
    toast(p.pago ? (parcelas.length > 1 ? `Parcela ${p.n} recebida ✦` : 'Marcado como recebido ✦') : 'Marcado como a receber.');
    return;
  }
  const proxima = parcelas.find((p) => !p.pago);
  if (proxima) { proxima.pago = true; proxima.pagoEm = isoDia(); }
  else if (parcelas.length === 1) { parcelas[0].pago = false; parcelas[0].pagoEm = null; }
  else { abrirAtendimento(a); return; }
  await dados.salva(COL, { ...a, parcelas });
  toast(proxima ? (parcelas.length > 1 ? `Parcela ${proxima.n} recebida ✦` : 'Marcado como recebido ✦') : 'Marcado como a receber.');
}

/* =========================================================
   FORMULÁRIO DO ATENDIMENTO
   ========================================================= */

function escolha(raiz, sel, aoMudar) {
  const el = raiz.querySelector(sel);
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-v]');
    if (!b) return;
    el.querySelectorAll('button[data-v]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    aoMudar?.(b.dataset.v);
  });
  return () => el.querySelector('[aria-pressed="true"]')?.dataset.v ?? null;
}

const botoes = (lista, atual) => lista.map((x) =>
  `<button type="button" data-v="${x.id}" aria-pressed="${x.id === atual}">${x.cor ? `<i style="background:${x.cor}"></i>` : ''}${x.nome}</button>`).join('');

const ouvintesNovo = new Set();
/** Registra uma função chamada a cada atendimento novo salvo; pode devolver um texto para o aviso curto. */
export const aoNovoAtendimento = (fn) => ouvintesNovo.add(fn);

/** Acha a ficha do paciente pelo nome digitado (prefere o id já ligado, se o nome ainda bate). */
function acharPaciente(nome, idLigado) {
  const n = normal(nome);
  if (!n) return null;
  const fichas = dados.lista('pacientes');
  const ligada = idLigado && fichas.find((p) => p.id === idLigado);
  if (ligada && normal(ligada.nome) === n) return ligada;
  const iguais = fichas.filter((p) => normal(p.nome) === n);
  return iguais.length === 1 ? iguais[0] : null;
}

/**
 * Abre a folha de atendimento (novo ou edição).
 * `prefill`: campos já preenchidos (ex.: { paciente, pacienteId, local, tipo }).
 * `aoSalvar`: chamado depois que uma venda NOVA é salva.
 * Se as regras ainda não foram preenchidas, abre primeiro a configuração.
 */
export function abrirAtendimento(atend = null, { data, prefill = {}, aoSalvar } = {}) {
  if (!temRegras() && !atend) { abrirRegras({ depois: () => abrirAtendimento(null, { data, prefill, aoSalvar }) }); return; }
  const novo = !atend;
  const a = atend ? structuredClone(atend) : {
    data: data || isoDia(), paciente: '', local: 'curitiba', tipo: 'avulsa', forma: 'pix',
    recorrente: false, parcelas: [], motivoDesconto: '', nota: '', ...prefill,
  };
  const precoDe = (tipo, ym) => regras(ym).precos[tipo] || 0;
  if (novo) { a.valorTabela = precoDe(a.tipo, a.data.slice(0, 7)); a.valor = a.valorTabela; }
  const jaRecebido = novo ? true : (a.parcelas || []).every((p) => p.pago);

  const f = abrirFolha(`
    <h3>${novo ? 'Novo' : 'Editar'} <em>atendimento</em></h3>
    <form id="f-at" novalidate>
      <div class="fld"><label for="a-pac">Paciente ou descrição</label>
        <input id="a-pac" list="a-pac-lista" value="${esc(a.paciente)}" placeholder="Ex.: Maria S." autocomplete="off" autofocus>
        <datalist id="a-pac-lista">${dados.lista('pacientes').filter((p) => !p.arquivado).map((p) => `<option value="${esc(p.nome)}">`).join('')}</datalist></div>
      <div class="fld"><span class="l">Onde atendeu</span><div class="opcoes" id="a-local">${botoes(LOCAIS, a.local)}</div></div>
      <div class="fld"><span class="l">Tipo</span><div class="opcoes" id="a-tipo">${botoes(TIPOS, a.tipo)}</div></div>
      <div class="fld valor-grande"><label for="a-valor">Valor cobrado</label>
        <input id="a-valor" inputmode="decimal" value="${numBR(a.valor)}" placeholder="R$ 0,00" autocomplete="off">
        <small id="a-tabela"></small></div>
      <div class="fld" id="a-desc-box" hidden><label for="a-desc">Motivo do desconto</label>
        <input id="a-desc" value="${esc(a.motivoDesconto || '')}" placeholder="Ex.: paciente antiga, ação especial" autocomplete="off"></div>
      <div class="fld"><span class="l">Forma de pagamento</span><div class="opcoes" id="a-forma">${botoes(FORMAS, a.forma)}</div></div>
      <div class="fld"><span class="l">Como paga</span>
        <div class="opcoes" id="a-modo">
          <button type="button" data-v="avista" aria-pressed="${!a.recorrente}">Valor inteiro</button>
          <button type="button" data-v="recorrente" aria-pressed="${!!a.recorrente}">Parcelado (uma parte por mês)</button>
        </div></div>
      <div id="a-parcelas"></div>
      <label class="chk" id="a-rec-box"><input type="checkbox" id="a-rec" ${jaRecebido ? 'checked' : ''}> Já recebi este valor</label>
      <div class="par">
        <div class="fld"><label for="a-data">Data</label><input id="a-data" type="date" value="${esc(a.data)}"></div>
        <div class="fld"><label for="a-nota">Anotação</label><input id="a-nota" value="${esc(a.nota || '')}" autocomplete="off"></div>
      </div>
      <div class="previa" id="a-previa" aria-live="polite"></div>
      <div class="erro" id="a-erro" role="alert"></div>
      ${novo ? '' : '<div class="opcoes acoes-tarefa"><button type="button" data-acao="apagar" class="perigo">Apagar atendimento</button></div>'}
      <div class="acts"><button type="button" class="btn sec" data-fechar>Cancelar</button><button type="submit" class="btn pri">Salvar</button></div>
    </form>`);

  const $ = (s) => f.querySelector(s);
  let parcelas = (a.parcelas || []).map((p) => ({ ...p }));

  const valorAtual = () => { const v = lerValor($('#a-valor').value); return Number.isFinite(v) ? r2(v) : 0; };
  const lerLocal = escolha(f, '#a-local', () => atualizar());
  const lerTipo = escolha(f, '#a-tipo', (tipo) => {
    const preco = precoDe(tipo, ($('#a-data').value || a.data).slice(0, 7));
    a.valorTabela = preco;
    if (preco) $('#a-valor').value = numBR(preco);
    if ($('#a-modo [aria-pressed="true"]')?.dataset.v === 'recorrente') parcelas = [];
    atualizar();
  });
  const lerForma = escolha(f, '#a-forma');
  let mes1 = (a.recorrente && (a.parcelas || []).length > 1) ? mesDaParcela(a, a.parcelas[0], 0) : null; // null = segue a data da venda
  let qtdParc = (a.recorrente && (a.parcelas || []).length > 1) ? a.parcelas.length : null;
  const lerModo = escolha(f, '#a-modo', () => { parcelas = []; atualizar(); });

  /** Monta a lista de parcelas do plano recorrente (uma por consulta). */
  function desenharParcelas() {
    const box = $('#a-parcelas');
    if (lerModo() !== 'recorrente') { box.innerHTML = ''; return; }
    const R = regras(($('#a-data').value || a.data).slice(0, 7));
    const n = Math.min(12, Math.max(2, qtdParc || parcelas.length || R.consultas[lerTipo()] || 3));
    const m1 = mes1 || ($('#a-data').value || a.data).slice(0, 7);
    if (!parcelas.length || parcelas.length !== n) {
      const total = valorAtual();
      const base = r2(Math.floor((total / n) * 100) / 100);
      parcelas = Array.from({ length: n }, (_, i) => ({ n: i + 1, valor: i === n - 1 ? r2(total - base * (n - 1)) : base, pago: false, pagoEm: null }));
    }
    box.innerHTML = `
      <div class="par">
        <div class="fld"><label for="a-nparc">Quantas parcelas</label><input id="a-nparc" type="number" min="2" max="12" inputmode="numeric" value="${n}"></div>
        <div class="fld"><label for="a-mes1">Primeira parcela em</label><input id="a-mes1" type="month" value="${m1}"></div>
      </div>
      <div class="fld"><span class="l">Cada parcela conta no mês dela · toque para marcar como recebida</span>
        <div class="parcelas">${parcelas.map((p, i) => `
          <button type="button" data-p="${i}" aria-pressed="${p.pago}"><b>${p.n}ª · ${mesPorExtenso(somarMeses(m1, i)).slice(0, 3).toLowerCase()}</b><span>${brl(p.valor)}</span><small>${p.pago ? 'recebida' : 'a receber'}</small></button>`).join('')}</div>
      </div>`;
    box.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => {
      const p = parcelas[b.dataset.p];
      p.pago = !p.pago; p.pagoEm = p.pago ? isoDia() : null;
      desenharParcelas(); atualizar(false);
    }));
    box.querySelector('#a-nparc').addEventListener('change', (e) => { qtdParc = Number(e.target.value) || n; parcelas = []; desenharParcelas(); atualizar(false); });
    box.querySelector('#a-mes1').addEventListener('change', (e) => { mes1 = e.target.value || null; desenharParcelas(); });
  }

  function atualizar(refazerParcelas = true) {
    if (refazerParcelas) desenharParcelas();
    const v = valorAtual();
    const tabela = Number(a.valorTabela) || 0;
    const desconto = tabela > 0 && v > 0 && v < tabela ? r2(tabela - v) : 0;
    $('#a-tabela').textContent = tabela ? (desconto ? `Tabela: ${brl(tabela)} · desconto de ${brl(desconto)}` : `Valor de tabela: ${brl(tabela)}`) : 'Sem preço de tabela para este tipo.';
    $('#a-desc-box').hidden = !desconto;
    $('#a-rec-box').hidden = lerModo() === 'recorrente';
    const R = regras(($('#a-data').value || a.data).slice(0, 7));
    const repasse = lerLocal() === 'campolargo' ? (v * R.pctCampoLargo) / 100 : 0;
    const imposto = (v * R.pctImposto) / 100;
    $('#a-previa').innerHTML = v > 0
      ? `Fica com você <strong>${brl(v - repasse - imposto)}</strong>${repasse ? ` · Campo Largo ${brl(repasse)}` : ''}${imposto ? ` · imposto ${brl(imposto)}` : ''}.<br><small>O aluguel e os custos fixos são descontados no total do mês.</small>`
      : 'Digite o valor para ver quanto fica com você.';
  }

  $('#a-valor').addEventListener('input', () => { if (lerModo() === 'recorrente') parcelas = []; atualizar(); });
  $('#a-data').addEventListener('change', () => atualizar(false));
  $('[data-fechar]').onclick = fecharFolha;
  atualizar();

  $('#f-at').onsubmit = async (ev) => {
    ev.preventDefault();
    const valor = valorAtual();
    if (!(valor > 0)) { $('#a-erro').textContent = 'Digite o valor cobrado.'; $('#a-valor').focus(); return; }
    const recorrente = lerModo() === 'recorrente';
    const dataVenda = $('#a-data').value || isoDia();
    let ps;
    if (recorrente) {
      const soma = r2(parcelas.reduce((s, p) => s + p.valor, 0));
      const m1 = mes1 || dataVenda.slice(0, 7);
      ps = parcelas.map((p, i) => ({ ...p, mes: somarMeses(m1, i), ...(i === parcelas.length - 1 ? { valor: r2(p.valor + valor - soma) } : {}) }));
    } else {
      const rec = $('#a-rec').checked;
      const antes = (a.parcelas || [])[0];
      ps = [{ n: 1, valor, pago: rec, pagoEm: rec ? (antes?.pagoEm || isoDia()) : null, mes: dataVenda.slice(0, 7) }];
    }
    const tabela = Number(a.valorTabela) || 0;
    const nome = $('#a-pac').value.trim();
    const pacienteId = acharPaciente(nome, a.pacienteId)?.id ?? null;
    const salvo = await dados.salva(COL, {
      ...a,
      paciente: nome, pacienteId,
      local: lerLocal(), tipo: lerTipo(), forma: lerForma(), recorrente,
      valorTabela: tabela, valor,
      motivoDesconto: tabela && valor < tabela ? $('#a-desc').value.trim() : '',
      data: dataVenda, nota: $('#a-nota').value.trim(), parcelas: ps,
    });
    // Outros módulos (pacientes) podem reagir a uma venda nova e devolver uma mensagem.
    let aviso = '';
    if (novo) for (const fn of ouvintesNovo) aviso = (await fn(salvo)) || aviso;
    fecharFolha();
    toast(aviso || (novo ? 'Atendimento lançado ✦' : 'Atendimento salvo.'));
    if (novo) aoSalvar?.(salvo);
  };

  f.querySelector('[data-acao="apagar"]')?.addEventListener('click', async () => {
    fecharFolha();
    if (await confirmar({ titulo: 'Apagar atendimento?', texto: `${esc(a.paciente || nomeTipo(a.tipo))} · ${brl(a.valor)}`, ok: 'Apagar', perigo: true })) {
      await dados.apaga(COL, a.id);
      toast('Atendimento apagado.');
    }
  });
}

/* =========================================================
   FORMULÁRIO DAS REGRAS
   ========================================================= */

/**
 * Regras do consultório. Valem a partir do mês indicado (padrão: mês atual).
 * `depois`: o que fazer após salvar (ex.: abrir o formulário de atendimento).
 */
export function abrirRegras({ ym = isoMes(), depois } = {}) {
  const primeira = !temRegras();
  const R = regras(ym);
  const campo = (id, rotulo, valor, sufixo, ajuda = '') => `
    <div class="fld"><label for="${id}">${rotulo}</label>
      <div class="com-sufixo"><input id="${id}" inputmode="decimal" value="${valor ? numBR(valor).replace(/,00$/, '') : ''}" autocomplete="off"><span>${sufixo}</span></div>
      ${ajuda ? `<small>${ajuda}</small>` : ''}</div>`;

  const f = abrirFolha(`
    <h3>${primeira ? 'Vamos configurar o seu <em>consultório</em>' : 'Regras do <em>consultório</em>'}</h3>
    <p class="sub">${primeira ? 'Preencha uma vez. Tudo fica guardado embaralhado no seu cofre e você pode mudar quando quiser.' : `As mudanças valem a partir de <b>${mesPorExtenso(ym)}</b>; os meses anteriores continuam com a regra antiga.`}</p>
    <form id="f-regras" novalidate>
      <div class="rot acc">Clínicas</div>
      <div class="par">
        ${campo('r-cl', 'Campo Largo fica com', R.pctCampoLargo, '%', 'de cada atendimento')}
        ${campo('r-cwb', 'Aluguel de Curitiba', R.aluguelCuritiba, 'R$/mês', 'cobrado todo mês')}
      </div>
      <div class="rot acc">Imposto e meta</div>
      <div class="par">
        ${campo('r-imp', 'Imposto (DAS)', R.pctImposto, '%', 'sobre o valor dos atendimentos')}
        ${campo('r-meta', 'Meta do mês (ganho líquido)', R.meta, 'R$/mês', 'vale para todos os trabalhos juntos; opcional')}
      </div>
      <div class="rot acc">Preços de tabela</div>
      <div class="par par3">
        ${campo('r-avulsa', 'Consulta avulsa', R.precos.avulsa, 'R$')}
        ${campo('r-tri', 'Acompanhamento 3 meses', R.precos.tri, 'R$')}
        ${campo('r-sem', 'Acompanhamento 6 meses', R.precos.sem, 'R$')}
      </div>
      <div class="par">
        ${campo('r-ctri', 'Consultas no de 3 meses', R.consultas.tri, 'consultas')}
        ${campo('r-csem', 'Consultas no de 6 meses', R.consultas.sem, 'consultas')}
      </div>
      <div class="rot acc">Custos fixos do consultório</div>
      ${R.custos.length
        ? `<div class="alert warn"><span class="d"></span><div>Você ainda tem <b>${R.custos.length} ${R.custos.length === 1 ? 'custo' : 'custos'}</b> aqui nas regras. Mova para <b>Contas fixas</b> para não contar duas vezes. <button type="button" class="link-mini" id="r-unificar">Unificar agora</button></div></div>`
        : '<div class="alert ok"><span class="d"></span><div>Os custos fixos (contadora, CRN, sistemas…) agora ficam em <b>Dinheiro → Gastos → Contas fixas</b>. Marque a conta como <b>CNPJ</b> e ela entra sozinha como custo do consultório.</div></div>'}
      <div class="erro" id="r-erro" role="alert"></div>
      <div class="acts" style="margin-top:14px"><button type="button" class="btn sec" data-fechar>${primeira ? 'Depois' : 'Cancelar'}</button><button type="submit" class="btn pri">Salvar</button></div>
    </form>`);

  const $ = (s) => f.querySelector(s);
  $('[data-fechar]').onclick = fecharFolha;
  $('#r-unificar')?.addEventListener('click', () => { fecharFolha(); setTimeout(abrirUnificacao, 260); });

  $('#f-regras').onsubmit = async (ev) => {
    ev.preventDefault();
    const num = (id) => { const v = lerValor($(id).value); return Number.isFinite(v) ? r2(v) : 0; };
    const nova = {
      pctCampoLargo: num('#r-cl'), aluguelCuritiba: num('#r-cwb'), pctImposto: num('#r-imp'), meta: num('#r-meta'),
      precos: { avulsa: num('#r-avulsa'), tri: num('#r-tri'), sem: num('#r-sem') },
      consultas: { tri: num('#r-ctri') || 3, sem: num('#r-csem') || 4 },
      custos: R.custos, // os custos fixos agora vêm das Contas fixas (CNPJ); estes só existem até a unificação
    };
    if (nova.pctCampoLargo > 100 || nova.pctImposto > 100) { $('#r-erro').textContent = 'Os percentuais precisam ficar entre 0 e 100.'; return; }
    const porMes = { ...regrasGuardadas(), [ym]: nova };
    await dados.salvaConfig('regrasConsultorio', { porMes });
    fecharFolha();
    toast('Regras salvas ✦');
    if (depois) setTimeout(depois, 300);
  };
}

/* =========================================================
   AVISOS PARA O PAINEL HOJE
   ========================================================= */

avisos.registrar('consultorio', () => {
  const lista = [];
  if (!temRegras()) {
    lista.push({ id: 'regras', tipo: 'mid', prioridade: 2, irPara: '#/dinheiro/consultorio', texto: 'Configure as regras do consultório (percentual, aluguel, imposto e preços) para o financeiro começar a calcular.' });
    return lista;
  }
  // O que falta receber dos pacientes fica só na aba Dinheiro → Consultório (não vira aviso no Hoje).
  // Contas do mês anterior ainda não marcadas como pagas
  const ant = calcular(somarMeses(isoMes(), -1));
  const abertas = ant.atendimentos ? ant.contas.filter((c) => !c.pago) : [];
  if (abertas.length) lista.push({ id: 'contas-ant', tipo: 'mid', prioridade: 3, irPara: '#/dinheiro/consultorio', texto: `Contas de ${mesPorExtenso(ant.ym).toLowerCase()} ainda não marcadas como pagas: ${abertas.map((c) => c.nome.replace(/ \(.*\)/, '')).join(', ')}.` });
  return lista;
});

/* =========================================================
   UNIFICAR OS CUSTOS FIXOS NAS CONTAS FIXAS
   Antes: custos fixos nas regras do consultório + contas fixas em Gastos
   (a mesma conta podia contar duas vezes). Agora: só Contas fixas; as do
   CNPJ são os custos do consultório.
   ========================================================= */

const norm = (t) => normal(String(t || '').replace(/\(.*?\)/g, ''));

/** Categoria sugerida (do CNPJ) pelo nome da conta. */
function categoriaDoCusto(nome) {
  const n = normal(nome);
  if (/(canva|capcut|claude|dietitian|live ?clin|app|sistema|software|chatgpt|notion)/.test(n)) return 'Ferramentas';
  if (/(inss|das|imposto|crn|anuidade|taxa)/.test(n)) return 'Impostos';
  if (/(contad|operadora|celular|internet|telefone)/.test(n)) return 'Serviços';
  return 'Outros';
}

export const custosLegados = () => regras(isoMes()).custos;
export const temCustosLegados = () => Object.values(regrasGuardadas()).some((r) => Array.isArray(r.custos) && r.custos.length);

/** Folha: mostra o que será movido, deixa escolher item a item e só move depois do OK. */
export function abrirUnificacao() {
  const itens = custosLegados().map((c) => ({ ...c, mensal: r2(custoMensal(c)) }));
  const existentes = S.fixasTodas();
  // já existe em Contas fixas? pelo nome, ou por ser uma conta CNPJ com o mesmo valor (pode ter outro nome)
  const achar = (c) => existentes.find((x) => norm(x.nome) === norm(c.nome) || (x.conta === 'CNPJ' && Math.abs((Number(x.valor) || 0) - c.mensal) < 0.01));
  const lista = itens.map((c) => ({ ...c, dup: achar(c) }));
  const ano = new Date().getFullYear();
  const nMover = lista.filter((c) => !c.dup).length;
  const f = abrirFolha(`
    <h3>Unificar custos fixos</h3>
    <p class="sub">Cada custo abaixo ou <b>vira uma conta fixa CNPJ</b> (valendo desde janeiro de ${ano}) ou, se já existe em Contas fixas, <b>não é copiado</b>. Depois o campo antigo fica vazio. Assim cada conta conta uma vez só.</p>
    <div class="linhas">${lista.map((c, i) => `
      <label class="linha" style="cursor:pointer">
        <input type="checkbox" data-i="${i}" ${c.dup ? '' : 'checked'} style="width:20px;height:20px;accent-color:var(--acc);flex:none">
        <span class="tx"><b>${esc(c.nome)}</b>
          <small>${c.dup
            ? `já existe em Contas fixas como “${esc(c.dup.nome)}” (${brl(c.dup.valor)}, ${c.dup.conta})${c.dup.conta !== 'CNPJ' ? ' · <b>está como CPF: troque para CNPJ para contar no consultório</b>' : ''}`
            : `${c.tipo === 'anual' ? `anual ${brl(c.valor)} ÷ 12` : 'mensal'} · ${categoriaDoCusto(c.nome)}`}</small></span>
        <span>${brl(c.mensal)}</span>
      </label>`).join('')}</div>
    <p class="sub" style="margin-top:10px;font-size:12.5px">Marcados serão criados em Contas fixas. Desmarcados não são copiados (e deixam de contar, porque o campo antigo é esvaziado). Se uma conta marcada já existe com outro nome, desmarque-a.</p>
    <label class="chk" style="margin-top:6px"><input type="checkbox" id="un-ok"> Já fiz o backup (Ajustes → Fazer backup agora)</label>
    <div class="erro" id="un-erro" role="alert"></div>
    <div class="acts"><button type="button" class="btn sec" data-fechar>Agora não</button><button type="button" class="btn pri" data-ok>Unificar</button></div>`);
  f.querySelector('[data-fechar]').onclick = fecharFolha;
  f.querySelector('[data-ok]').onclick = async () => {
    if (!f.querySelector('#un-ok').checked) { f.querySelector('#un-erro').textContent = 'Faça o backup antes e marque a caixinha.'; return; }
    const marcados = [...f.querySelectorAll('input[data-i]')].filter((x) => x.checked).map((x) => lista[Number(x.dataset.i)]);
    for (const c of marcados) {
      await dados.salva('fixas', { nome: c.nome, valor: c.mensal, dia: 5, conta: 'CNPJ', cat: categoriaDoCusto(c.nome), ativo: true, desde: `${ano}-01`, ate: '' });
    }
    // esvazia os custos de todas as regras
    const porMes = Object.fromEntries(Object.entries(regrasGuardadas()).map(([k, r]) => [k, { ...r, custos: [] }]));
    await dados.salvaConfig('regrasConsultorio', { porMes });
    fecharFolha();
    toast(`Pronto ✦ ${marcados.length} ${marcados.length === 1 ? 'conta movida' : 'contas movidas'} para Contas fixas (CNPJ).`);
  };
}

/** A próxima parcela ainda não recebida de uma venda: { i, valor, mes } ou null. */
export function proximaParcela(a) {
  const ps = parcelasDe(a);
  const i = ps.findIndex((p) => !p.pago);
  return i < 0 ? null : { i, valor: Number(ps[i].valor) || 0, mes: mesDaParcela(a, ps[i], i), n: ps[i].n, total: ps.length };
}

/** Marca uma parcela como recebida hoje. */
export async function receberParcela(a, i) {
  const parcelas = parcelasDe(a).map((p) => ({ ...p }));
  if (!parcelas[i] || parcelas[i].pago) return;
  parcelas[i].pago = true; parcelas[i].pagoEm = isoDia();
  await dados.salva(COL, { ...a, parcelas });
}
