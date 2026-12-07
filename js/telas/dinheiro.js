/* =========================================================
   Fluere · Dinheiro
   Três partes: Consultório · Gastos · Resumo geral.
   Endereços: #/dinheiro/consultorio, #/dinheiro/gastos, #/dinheiro/resumo
   Consultório funciona de verdade (módulo financeiro).
   Gastos chega na próxima etapa; o Resumo já usa o líquido real.
   ========================================================= */

import * as G from '../nucleo/graficos.js';
import { cabecalho, painel, kpi, abas, icone, areaLimpa } from '../nucleo/ui.js';
import { brl, r2, esc, normal, isoMes, mesPorExtenso, somarMeses, diaPorExtenso, diaMes, deIso } from '../nucleo/util.js';
import * as C from '../modulos/consultorio.js';
import * as S from '../modulos/gastos.js';
import * as W from '../modulos/trabalhos.js';
import * as An from '../modulos/analise.js';

const PARTES = [
  { rota: 'resumo', nome: 'Resumo geral', desenhar: resumo, ligar: (el) => el.addEventListener('click', (e) => { if (e.target.closest('[data-cfg-g]')) S.abrirConfigGastos(); else if (e.target.closest('[data-regras]')) C.abrirRegras({ ym: estado.mes }); else if (e.target.closest('[data-analise]')) An.abrirAnalise(); }) },
  { rota: 'consultorio', nome: 'Consultório', desenhar: consultorio, ligar: ligarConsultorio },
  { rota: 'gastos', nome: 'Gastos', desenhar: gastos, ligar: ligarGastos },
];

/* O que a tela lembra enquanto você navega */
const estado = { mes: isoMes(), filtro: 'tudo', busca: '', filtroG: 'tudo', buscaG: '' };
let ultimo = null;

export function desenhar(el, partes = ultimo?.partes ?? []) {
  el = areaLimpa(el);
  ultimo = { el, partes };
  const atual = PARTES.find((p) => p.rota === partes[0]) || PARTES[0];
  el.innerHTML = `
    ${cabecalho({ sup: 'Finanças', titulo: mesPorExtenso(estado.mes).replace(/ (\d{4})$/, ' <em>$1</em>') })}
    <div class="nav-mes">
      ${abas('dinheiro', PARTES, atual.rota)}
      <div class="nav-semana">
        <button class="redondo" data-mes="-1" aria-label="Mês anterior">${icone.voltar(18)}</button>
        <button class="redondo" data-mes="1" aria-label="Próximo mês">${icone.seta(18)}</button>
        ${estado.mes !== isoMes() ? '<button class="link-mini" data-mes="hoje">mês atual</button>' : ''}
      </div>
    </div>
    ${atual.desenhar()}`;
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-mes]');
    if (!b) return;
    estado.mes = b.dataset.mes === 'hoje' ? isoMes() : somarMeses(estado.mes, Number(b.dataset.mes));
    redesenhar();
  });
  atual.ligar?.(el);
}
const redesenhar = () => ultimo && desenhar(ultimo.el, ultimo.partes);

const pct = (v, total) => (total > 0 ? Math.round((v / total) * 100) : 0);
const curto = (v) => (Math.abs(v) >= 100000 ? `R$ ${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : Math.abs(v) >= 1000 ? brl(Math.round(v)).replace(/,00$/, '') : brl(v).replace(/,00$/, ''));
/** Para o meio das roscas, onde cabe pouco: 4450 → "R$ 4,5 mil" */
const mini = (v) => (Math.abs(v) >= 1000 ? `R$ ${(v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : brl(v).replace(',00', ''));

/* =========================================================
   CONSULTÓRIO
   ========================================================= */

function consultorio() {
  if (!C.temRegras()) {
    return `
      <section class="hero">
        <div>
          <div class="ola">Primeiro passo ✦</div>
          <h1>Vamos configurar o seu <em>consultório</em>.</h1>
          <p>Percentual de Campo Largo, aluguel de Curitiba, imposto, preços e custos fixos. Leva 2 minutos e fica guardado no seu cofre.</p>
        </div>
        <div class="acts"><button class="btn pri" data-regras>${icone.ajustes(18)} Configurar agora</button></div>
      </section>`;
  }

  const c = C.calcular(estado.mes);
  const ant = C.calcular(somarMeses(estado.mes, -1));
  const negativo = c.liquido < 0; // os custos do mês passaram do que foi faturado
  const descontos = [
    { rotulo: 'Fica com você', valor: Math.max(0, c.liquido), cor: 'var(--g4)' },
    { rotulo: 'Campo Largo', valor: c.repasse, cor: 'var(--g2)' },
    { rotulo: 'Aluguel Curitiba', valor: c.aluguel, cor: 'var(--g3)' },
    { rotulo: 'Imposto', valor: c.imposto, cor: 'var(--g6)' },
    { rotulo: 'Custos fixos', valor: c.totalCustos, cor: 'var(--g5)' },
  ];

  /* Leituras do mês (alertas e comparações) */
  const leituras = [];
  if (c.aluguel > 0) {
    const sobra = c.brutoCWB - c.aluguel;
    leituras.push(sobra >= 0
      ? `<li class="alert ok"><span class="d"></span><div>Curitiba já cobriu o aluguel de <strong>${brl(c.aluguel)}</strong> e sobraram <strong>${brl(sobra)}</strong>.</div></li>`
      : `<li class="alert warn"><span class="d"></span><div>Faltam <strong>${brl(-sobra)}</strong> de atendimentos em Curitiba para cobrir o aluguel de <strong>${brl(c.aluguel)}</strong>.</div></li>`);
  }
  if (c.brutoCL > 0) leituras.push(`<li class="alert"><span class="d"></span><div>Em Campo Largo, <strong>${brl(c.repasse)}</strong> vão para a clínica e <strong>${brl(c.brutoCL - c.repasse)}</strong> ficam com você (antes do imposto).</div></li>`);
  if (c.aReceber > 0) leituras.push(`<li><button class="alert warn" data-filtro="receber"><span class="d"></span><div><strong>${brl(c.aReceber)}</strong> ainda a receber deste mês. Toque para ver.</div></button></li>`);
  if (negativo) leituras.push(`<li class="alert warn"><span class="d"></span><div>Os custos do consultório neste mês (<strong>${brl(r2(c.bruto - c.liquido))}</strong>) passaram do faturamento (<strong>${brl(c.bruto)}</strong>). Os outros trabalhos (RT e Bela Flor) aparecem no Resumo geral.</div></li>`);
  else if (c.bruto > 0) leituras.push(`<li class="alert"><span class="d"></span><div>De cada R$ 100 que você fatura, <strong>${brl((c.liquido / c.bruto) * 100)}</strong> ficam com você.</div></li>`);
  if (ant.bruto > 0 && c.bruto > 0) {
    const v = Math.round(((c.bruto - ant.bruto) / ant.bruto) * 100);
    leituras.push(`<li class="alert ${v >= 0 ? 'ok' : 'mid'}"><span class="d"></span><div>O bruto ${v === 0 ? 'ficou igual' : v > 0 ? 'subiu' : 'caiu'}${v === 0 ? '' : ` <strong>${Math.abs(v)}%</strong>`} em relação a ${mesPorExtenso(ant.ym).split(' ')[0].toLowerCase()} (${brl(ant.bruto)}).</div></li>`);
  }

  const aviso = C.temCustosLegados() ? `<div class="alert warn"><span class="d"></span><div>Seus <b>custos fixos</b> ainda estão nas regras do consultório. Para não contar duas vezes, mova-os para <b>Contas fixas</b> (CNPJ). <button type="button" class="link-mini" data-unificar>Unificar agora</button></div></div>` : '';
  return `
    ${aviso}
    <div class="grade g-kpi">
      ${kpi({ rot: 'Ganho bruto', valor: curto(c.bruto), sub: `${c.atendimentos} ${c.atendimentos === 1 ? 'atendimento' : 'atendimentos'}`, classe: 'quente' })}
      ${kpi({ rot: negativo ? 'Resultado do consultório' : 'Ganho líquido', valor: curto(c.liquido), sub: negativo ? `faltaram ${brl(-c.liquido)} para cobrir os custos` : 'depois de repasse, aluguel, imposto e contas fixas CNPJ', classe: negativo ? 'neg' : 'verde' })}
      ${kpi({ rot: 'A receber', valor: curto(c.aReceber), sub: c.aReceber ? 'deste mês' : 'tudo recebido ✦' })}
      ${kpi({ rot: 'Contas fixas CNPJ', valor: c.custos.filter((x) => x.fixaId).length, unidade: 'contas', sub: `${brl(r2(c.custos.filter((x) => x.fixaId).reduce((t, x) => t + x.mensal, 0)))} por mês · vêm de Contas fixas`, classe: 'rosa' })}
    </div>

    <div class="grade g-21">
      ${painel({ rot: 'Para onde vai cada real', titulo: 'Do bruto ao <em>líquido</em>',
        corpo: `
          ${c.bruto ? G.pilha(descontos) : G.pilha([])}
          <div class="linhas">
            <div class="linha"><span class="tx"><b>Ganho bruto</b><small>${c.atendimentos} ${c.atendimentos === 1 ? "atendimento" : "atendimentos"} no mês</small></span><span class="num">${brl(c.bruto)}</span></div>
            ${c.repasse ? `<div class="linha"><span class="tx"><small><i class="pt" style="background:var(--g2)"></i>Repasse Campo Largo (${String(c.R.pctCampoLargo).replace('.', ',')}%)</small></span><span class="num menos">− ${brl(c.repasse)}</span></div>` : ''}
            ${c.aluguel ? `<div class="linha"><span class="tx"><small><i class="pt" style="background:var(--g3)"></i>Aluguel Curitiba</small></span><span class="num menos">− ${brl(c.aluguel)}</span></div>` : ''}
            ${c.imposto ? `<div class="linha"><span class="tx"><small><i class="pt" style="background:var(--g6)"></i>Imposto / DAS (${String(c.R.pctImposto).replace('.', ',')}%)</small></span><span class="num menos">− ${brl(c.imposto)}</span></div>` : ''}
            ${c.totalCustos ? `<div class="linha"><span class="tx"><small><i class="pt" style="background:var(--g5)"></i>Contas fixas CNPJ (${c.custos.filter((x) => x.mensal).map((x) => esc(x.nome)).join(', ')})</small></span><span class="num menos">− ${brl(c.totalCustos)}</span></div>` : ''}
            <div class="linha"><span class="tx"><b>${negativo ? 'Resultado do consultório' : 'Ganho líquido'}</b>${negativo ? '<small>os custos passaram do faturamento</small>' : ''}</span><span class="valor ${c.liquido >= 0 ? 'pos-txt' : 'neg-txt'}">${brl(c.liquido)}</span></div>
          </div>` })}

      ${painel({ rot: 'Leituras do mês', titulo: 'Alertas',
        corpo: leituras.length ? `<ul class="alerts">${leituras.join('')}</ul>` : '<div class="vazio">Lance os atendimentos do mês e as leituras aparecem aqui ✦</div>' })}
    </div>

    <div class="grade g-2">
      ${painel({ rot: 'De onde veio', titulo: 'Por <em>local</em>',
        corpo: `<div class="rosca-bloco">${G.rosca(c.porLocal.filter((x) => x.valor), { centro: mini(c.bruto), sub: 'bruto' })}
          <div class="legenda">${c.porLocal.map((l) => `<div><i style="background:${l.cor}"></i><span>${l.nome} · ${l.qtd}</span><span class="p">${pct(l.valor, c.bruto)}%</span></div>`).join('')}</div></div>` })}
      ${painel({ rot: 'De onde veio', titulo: 'Por <em>tipo</em>',
        corpo: `<div class="rosca-bloco">${G.rosca(c.porTipo.filter((x) => x.valor), { centro: String(c.atendimentos), sub: 'atendimentos' })}
          <div class="legenda">${c.porTipo.filter((t) => t.id !== 'outro' || t.qtd).map((t) => `<div><i style="background:${t.cor}"></i><span>${t.curto} · ${t.qtd}</span><span class="p">${pct(t.valor, c.bruto)}%</span></div>`).join('')}</div></div>` })}
    </div>

    <div class="grade g-12">
      ${painel({ rot: 'Contas do mês', titulo: 'O que <em>pagar</em>',
        corpo: c.contas.length
          ? `<div class="linhas quebra">${c.contas.map((x) => `
              <div class="linha">
                <button class="caixa-chk ${x.pago ? 'ok' : ''}" data-conta="${esc(x.id)}" aria-label="${x.pago ? 'Marcar como não pago' : 'Marcar como pago'}: ${esc(x.nome)}">${x.pago ? icone.check(14) : ''}</button>
                <span class="tx"><b style="${x.pago ? 'color:var(--soft)' : ''}">${esc(x.nome)}</b><small>${x.pago ? 'pago ✦' : 'a pagar'}</small></span>
                <span class="num">${brl(x.valor)}</span>
              </div>`).join('')}</div>
            <button class="link-mini" data-regras style="align-self:flex-start">ajustar regras e custos</button>`
          : '<div class="vazio">Sem contas neste mês.</div>' })}
      ${painel({ rot: 'Extrato', titulo: 'Atendimentos do <em>mês</em>', corpo: extrato(c) })}
    </div>`;
}

function extrato(c) {
  const filtros = [['tudo', 'Tudo'], ['curitiba', 'Curitiba'], ['campolargo', 'Campo Largo'], ['online', 'Online'], ['receber', 'A receber']];
  const q = normal(estado.busca.trim());
  const itens = c.itens.filter(({ a, p }) => {
    if (['curitiba', 'campolargo', 'online'].includes(estado.filtro) && a.local !== estado.filtro) return false;
    if (estado.filtro === 'receber' && p.pago) return false;
    if (q && !normal(`${a.paciente} ${C.nomeTipo(a.tipo)} ${C.nomeLocal(a.local)} ${C.nomeForma(a.forma)} ${a.nota || ''}`).includes(q)) return false;
    return true;
  });
  // vendas feitas neste mês (por dia) e parcelas que vieram de vendas de outros meses
  const doMesAtual = itens.filter(({ a }) => String(a.data).slice(0, 7) === c.ym);
  const deOutros = itens.filter(({ a }) => String(a.data).slice(0, 7) !== c.ym);
  const grupos = [];
  for (const it of doMesAtual) {
    if (!grupos.length || grupos.at(-1).data !== it.a.data) grupos.push({ data: it.a.data, itens: [] });
    grupos.at(-1).itens.push(it);
  }
  const linha = ({ a, p, i }) => {
    const total = C.parcelasDe(a).length;
    const outroMes = String(a.data).slice(0, 7) !== c.ym;
    return `
        <div class="linha">
          <span class="marca-area" style="background:${C.LOCAIS.find((l) => l.id === a.local)?.cor}"></span>
          <button class="tx" data-editar-at="${a.id}" style="text-align:left"><b>${esc(a.paciente || C.nomeTipo(a.tipo))}${total > 1 ? ` · parcela ${p.n}/${total}` : ''}</b>
            <small>${C.nomeTipo(a.tipo)} · ${C.nomeLocal(a.local)} · ${C.nomeForma(a.forma)}${outroMes ? ` · venda de ${diaMes(a.data)}` : (total > 1 ? ` · total ${brl(a.valor)}` : '')}${a.motivoDesconto ? ` · desconto: ${esc(a.motivoDesconto)}` : ''}</small></button>
          <span class="chips" style="flex-direction:column;align-items:flex-end;gap:4px"><span class="num" style="font-weight:600">${brl(p.valor)}</span>
            <button class="chip ${p.pago ? 'pos' : 'neg'}" data-receber="${a.id}" data-parc="${i}">${p.pago ? 'recebido' : 'a receber'}</button></span>
        </div>`;
  };
  return `
    <input class="busca" type="search" id="busca-ext" placeholder="Buscar paciente, tipo ou forma de pagamento" value="${esc(estado.busca)}" autocomplete="off">
    <div class="filtros">${filtros.map(([v, n]) => `<button class="chip ${estado.filtro === v ? 'acc' : ''}" data-filtro="${v}">${n}</button>`).join('')}
      <span style="flex:1"></span><button class="btn pri" data-novo-at>${icone.soma(16)} Atendimento</button></div>
    ${itens.length ? `${grupos.map((g) => `
      <div class="dia-ext">${diaPorExtenso(deIso(g.data))}</div>
      <div class="linhas">${g.itens.map(linha).join('')}</div>`).join('')}
      ${deOutros.length ? `<div class="dia-ext">Parcelas de vendas de outros meses</div><div class="linhas">${deOutros.map(linha).join('')}</div>` : ''}`
      : `<div class="vazio">${c.itens.length ? 'Nada com esse filtro.' : 'Nenhum atendimento ou parcela neste mês. Toque em “+ Atendimento” ✦'}</div>`}`;
}

function ligarConsultorio(el) {
  const acha = (id) => C.todos().find((a) => a.id === id);
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.unificar !== undefined) C.abrirUnificacao();
    else if (b.dataset.regras !== undefined) C.abrirRegras({ ym: estado.mes });
    else if (b.dataset.novoAt !== undefined) C.abrirAtendimento(null, { data: estado.mes === isoMes() ? undefined : `${estado.mes}-01` });
    else if (b.dataset.editarAt) C.abrirAtendimento(acha(b.dataset.editarAt));
    else if (b.dataset.receber) await C.alternarRecebido(acha(b.dataset.receber), b.dataset.parc !== undefined ? Number(b.dataset.parc) : undefined);
    else if (b.dataset.conta) await C.alternarConta(estado.mes, b.dataset.conta);
    else if (b.dataset.filtro) { estado.filtro = b.dataset.filtro; redesenhar(); }
  });
  const busca = el.querySelector('#busca-ext');
  busca?.addEventListener('input', () => {
    estado.busca = busca.value;
    const pos = busca.selectionStart;
    redesenhar();
    const nova = ultimo.el.querySelector('#busca-ext');
    nova.focus(); nova.setSelectionRange(pos, pos);
  });
}


/* =========================================================
   GASTOS (CPF e CNPJ)
   ========================================================= */
const FILTROS_GASTO = [['tudo', 'Tudo'], ['CNPJ', 'CNPJ'], ['CPF', 'CPF'], ['rev', 'Revisar']];

function gastos() {
  const s = S.calcular(estado.mes);
  const cfg = S.config();
  const q = normal(estado.buscaG.trim());
  const lista = s.L.filter((g) => {
    if (estado.filtroG === 'CNPJ' && g.conta !== 'CNPJ') return false;
    if (estado.filtroG === 'CPF' && g.conta !== 'CPF') return false;
    if (estado.filtroG === 'rev' && !g.revisar) return false;
    if (q && !normal(`${g.desc} ${g.cat} ${g.conta} ${S.nomeMeio(g.meio)}`).includes(q)) return false;
    return true;
  });
  const grupos = [];
  for (const g of lista) { if (!grupos.length || grupos.at(-1).data !== g.data) grupos.push({ data: g.data, itens: [] }); grupos.at(-1).itens.push(g); }
  const pagos = S.fixasPagas(estado.mes);
  const cores = s.categorias.map((c, i) => ({ ...c, cor: G.CORES[i % G.CORES.length] }));
  const dicas = S.dicas(estado.mes);
  const aAjustar = S.mesesParaAjustar().length;

  return `
    ${aAjustar ? `<div class="alert warn"><span class="d"></span><div><b>${aAjustar} ${aAjustar === 1 ? 'gasto de cartão pode estar' : 'gastos de cartão podem estar'}</b> no mês errado, pelo fechamento da fatura. <button type="button" class="link-mini" data-ajustar-meses>Conferir e ajustar</button></div></div>` : ''}
    <div class="grade g-kpi">
      ${kpi({ rot: 'Gasto no mês', valor: curto(s.total), sub: s.limite ? `limite de ${brl(s.limite)}` : '<button class="link-mini" data-cfg-g>definir limite</button>', extra: s.pctLimite == null ? '' : G.trilho(s.pctLimite, s.pctLimite >= 100 ? 'var(--neg-forte)' : s.pctLimite >= 80 ? 'var(--g3)' : 'var(--g4)'), classe: 'quente' })}
      ${kpi({ rot: 'CPF', valor: curto(s.cpf), sub: `${pct(s.cpf, s.total)}% do total`, classe: 'rosa' })}
      ${kpi({ rot: 'CNPJ', valor: curto(s.cnpj), sub: s.totalFixasCNPJ ? `${brl(s.totalFixasCNPJ)} em contas fixas (custo do consultório)` : `${pct(s.cnpj, s.total)}% do total` })}
      ${kpi({ rot: 'Para revisar', valor: s.revisar, unidade: s.revisar === 1 ? 'gasto' : 'gastos', sub: s.revisar ? '<button class="link-mini" data-filtro-g="rev">ver agora</button>' : 'CPF ou CNPJ?' })}
    </div>

    <div class="grade g-12">
      ${painel({ rot: 'Para onde foi', titulo: 'Por <em>categoria</em>',
        corpo: `<div class="rosca-bloco">${G.rosca(cores, { centro: mini(s.total), sub: 'gastos do mês' })}
          <div class="legenda">${cores.length ? cores.slice(0, 7).map((c) => `<div><i style="background:${c.cor}"></i><span>${esc(c.rotulo)}</span><span class="p">${pct(c.valor, s.total)}%</span></div>`).join('') : '<div class="vazio" style="padding:0;text-align:left">Sem gastos neste mês.</div>'}</div></div>` })}
      ${painel({ rot: 'Faturas e contas fixas', titulo: 'O que <em>pagar</em>',
        corpo: `
          ${s.porMeio.length ? `<div class="linhas">${s.porMeio.map((m) => `<div class="linha"><span class="tx"><b>${esc(m.nome)}</b><small>${m.qtd} ${m.qtd === 1 ? 'lançamento' : 'lançamentos'}</small></span><span class="num">${brl(m.valor)}</span></div>`).join('')}</div>` : ''}
          ${s.F.length ? `<div class="rot">Contas fixas · ${s.fixasPagasN} de ${s.F.length} pagas</div>
            <div class="linhas quebra">${s.F.map((f) => `<div class="linha">
              <button class="caixa-chk ${pagos[f.id] ? 'ok' : ''}" data-fixa-paga="${f.id}" aria-label="Marcar ${esc(f.nome)}">${pagos[f.id] ? icone.check(14) : ''}</button>
              <button class="tx" data-fixa="${f.id}" style="text-align:left"><b style="${pagos[f.id] ? 'color:var(--soft)' : ''}">${esc(f.nome)}</b><small>vence dia ${f.dia} · ${f.conta}${f.conta === 'CNPJ' ? ' · custo do consultório' : ''}</small></button>
              <span class="num">${brl(f.valor)}</span></div>`).join('')}</div>` : '<div class="vazio" style="padding:8px 0">Aluguel, luz, internet, academia… cadastre uma vez e elas entram todo mês.</div>'}
          ${s.futuros ? `<div class="dica"><span>Já comprometido nos próximos meses (parcelas): <b>${brl(s.futuros)}</b></span></div>` : ''}
          <div class="acts"><button class="btn contorno" data-nova-fixa>${icone.soma(16)} Conta fixa</button><button class="btn contorno" data-cfg-g>${icone.ajustes(16)} Ajustes</button></div>` })}
    </div>

    ${dicas.map((t) => `<div class="dica"><span>${t}</span></div>`).join('')}

    ${painel({ rot: 'Extrato', titulo: 'Lançamentos do <em>mês</em>',
      corpo: `
        <input class="busca" type="search" id="busca-g" placeholder="Buscar por descrição, categoria ou cartão" value="${esc(estado.buscaG)}" autocomplete="off">
        <div class="filtros">${FILTROS_GASTO.map(([v, n]) => `<button class="chip ${estado.filtroG === v ? 'acc' : ''}" data-filtro-g="${v}">${n}${v === 'rev' && s.revisar ? ` · ${s.revisar}` : ''}</button>`).join('')}
          <span style="flex:1"></span><button class="btn contorno" data-importar>Importar fatura</button><button class="btn pri" data-novo-g>${icone.soma(16)} Gasto</button></div>
        ${lista.length ? grupos.map((gr) => `
          <div class="dia-ext">${diaPorExtenso(deIso(gr.data))}</div>
          <div class="linhas">${gr.itens.map((g) => `
            <div class="linha">
              <button class="tx" data-editar-g="${g.id}" style="text-align:left"><b>${esc(g.desc)}</b>
                <small>${esc(g.cat)} · ${esc(S.nomeMeio(g.meio))}${g.revisar ? ' · <span class="chip neg" style="padding:1px 8px">revisar</span>' : ''}</small></button>
              <span class="chips" style="flex-direction:column;align-items:flex-end;gap:4px"><span class="num ${g.valor < 0 ? 'neg-txt' : ''}" style="font-weight:600">${brl(g.valor)}</span>
                <span class="chips">${g.revisar && estado.filtroG === 'rev' ? `<button class="chip pos" data-confirmar-g="${g.id}">confirmar</button>` : ''}<button class="chip ${g.conta === 'CNPJ' ? 'mid' : 'acc'}" data-trocar-g="${g.id}" aria-label="Trocar conta (agora ${g.conta})">${g.conta}</button></span></span>
            </div>`).join('')}</div>`).join('')
          : `<div class="vazio">${s.L.length ? 'Nada com esse filtro.' : 'Nenhum gasto neste mês. Toque em “+ Gasto” ou em “Importar fatura” ✦'}</div>`}` })}`;
}

function ligarGastos(el) {
  const acha = (id) => S.todos().find((g) => g.id === id);
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.novoG !== undefined) S.abrirGasto(null, { mes: estado.mes });
    else if (d.editarG) S.abrirGasto(acha(d.editarG));
    else if (d.importar !== undefined) S.abrirImportacao();
    else if (d.ajustarMeses !== undefined) S.abrirAjusteDeMeses();
    else if (d.trocarG) await S.trocarConta(acha(d.trocarG));
    else if (d.confirmarG) await S.confirmarGasto(acha(d.confirmarG));
    else if (d.filtroG) { estado.filtroG = d.filtroG; redesenhar(); }
    else if (d.novaFixa !== undefined) S.abrirFixa();
    else if (d.fixa) S.abrirFixa(S.fixasTodas().find((f) => f.id === d.fixa));
    else if (d.fixaPaga) await S.alternarFixaPaga(estado.mes, d.fixaPaga);
    else if (d.cfgG !== undefined) S.abrirConfigGastos();
  });
  const busca = el.querySelector('#busca-g');
  busca?.addEventListener('input', () => {
    estado.buscaG = busca.value;
    const pos = busca.selectionStart;
    redesenhar();
    const nova = ultimo.el.querySelector('#busca-g');
    nova.focus(); nova.setSelectionRange(pos, pos);
  });
}

/* =========================================================
   RESUMO GERAL (entrou · saiu · sobrou)
   Entrou = faturamento (consultório bruto + trabalhos recebidos).
   Saiu = gastos CPF e CNPJ + contas fixas pessoais + custos do consultório.
   Os custos do consultório (aluguel, custos fixos, repasse e imposto) entram em "saiu"; eles já são
   calculados na aba Consultório e NÃO estão nos gastos (para não contar duas vezes).
   ========================================================= */
function resumo() {
  const ym = estado.mes;
  const c = C.calcular(ym), s = S.calcular(ym), cfg = S.config(), w = W.entradas(ym);
  // Ganho líquido = consultório depois dos custos (repasse, aluguel, imposto e contas fixas CNPJ) + trabalhos recebidos.
  // Saiu = TUDO que saiu: custos do consultório + contas fixas pessoais + gastos do mês.
  // Sobrou = faturamento bruto total − tudo que saiu (é o mesmo que ganho líquido − gastos pessoais).
  const ganho = r2(c.liquido + w.recebido);
  const brutoTotal = r2(c.bruto + w.recebido);
  const custosCons = r2(c.bruto - c.liquido);
  const pessoal = s.totalPessoal;
  const saiu = r2(custosCons + pessoal);
  const sobrou = r2(brutoTotal - saiu);
  const meta = c.R.meta;
  const metaPct = meta > 0 ? (ganho / meta) * 100 : null;
  const meses = Array.from({ length: 6 }, (_, i) => somarMeses(ym, i - 5));
  const barras = meses.map((m) => {
    const v = r2(C.calcular(m).liquido + W.entradas(m).recebido - S.calcular(m).totalPessoal); // faturamento − tudo que saiu
    return { rotulo: mesPorExtenso(m).slice(0, 3).toLowerCase(), valor: Math.max(0, v), on: m === ym, dica: brl(v) };
  });
  const cores = s.categorias.map((x, i) => ({ ...x, cor: G.CORES[i % G.CORES.length] }));
  const sobraPct = cfg.metaSobra > 0 ? Math.max(0, (sobrou / cfg.metaSobra) * 100) : null;
  const dicas = S.dicas(ym);
  const linha = (cor, nome, valor) => `<div><i style="background:${cor}"></i><span>${nome}</span><span class="p">${typeof valor === 'string' ? valor : brl(valor)}</span></div>`;
  const total = (nome, valor, cls = '') => `<div style="border-top:1px solid var(--line);padding-top:9px"><i style="background:transparent"></i><span><b>${nome}</b></span><span class="p ${cls}"><b>${brl(valor)}</b></span></div>`;
  const partesCustos = [[c.repasse, 'repasse'], [c.aluguel, 'aluguel'], [c.imposto, 'imposto'], [c.totalCustos, 'contas fixas CNPJ']].filter(([v]) => v > 0).map(([v, n]) => `${n} ${curto(v)}`).join(' · ');
  return `
    <section class="resumo-hero">
      <div class="rot">Ganho líquido do mês</div>
      <div class="num2 ${ganho < 0 ? 'neg-txt' : ''}">${brl(Math.round(ganho)).replace(/,00$/, '')}</div>
      <small>depois dos custos do consultório · faturamento bruto total ${curto(brutoTotal)}</small>
      ${metaPct == null ? '<small><button type="button" class="link-mini" data-regras>definir meta do mês</button></small>'
        : `${G.trilho(metaPct, metaPct >= 100 ? 'var(--g4)' : 'var(--g1)')}<small><b class="${metaPct >= 100 ? 'pos-txt' : ''}">${Math.round(metaPct)}% da meta de ${brl(meta)}</b>${metaPct >= 100 ? ' · meta batida ✦' : ` · faltam ${brl(meta - ganho)}`} <button type="button" class="link-mini" data-regras>ajustar</button></small>`}
    </section>
    <div class="duas">
      ${kpi({ rot: 'Saiu', valor: curto(saiu), sub: `consultório ${curto(custosCons)} + pessoal ${curto(pessoal)}` })}
      ${kpi({ rot: 'Sobrou', valor: curto(sobrou), sub: `bruto ${curto(brutoTotal)} − saiu ${curto(saiu)}`, extra: sobraPct == null ? '' : G.trilho(sobraPct, sobraPct >= 100 ? 'var(--g4)' : 'var(--g1)'), classe: 'verde' })}
    </div>
    <div class="grade g-2">
      ${painel({ rot: 'De onde veio', titulo: 'Ganho líquido',
        corpo: `<div class="legenda">
          ${linha('var(--g1)', 'Consultório · faturou', c.bruto)}
          ${custosCons ? `${linha('var(--bg2)', 'Custos do consultório', `− ${brl(custosCons)}`)}<div class="sub-linha">${partesCustos}</div>` : ''}
          ${total('Resultado do consultório', c.liquido, c.liquido < 0 ? 'neg-txt' : '')}
          ${w.linhas.map((l) => linha(l.cor, l.nome, l.recebido ? l.valor : l.valor > 0 ? `a receber ${brl(l.valor)}` : 'valor não informado')).join('')}
          ${total('Ganho líquido', ganho)}</div>
          ${c.liquido < 0 ? '<small style="color:var(--soft)">Neste mês os custos do consultório passaram do que ele faturou.</small>' : ''}` })}
      ${painel({ rot: 'Para onde saiu', titulo: 'Saídas',
        corpo: `<div class="legenda">
          <div class="grupo-leg">Consultório</div>
          ${c.repasse ? linha('var(--g7)', 'Repasse Campo Largo', c.repasse) : ''}
          ${c.aluguel ? linha('var(--g3)', 'Aluguel Curitiba', c.aluguel) : ''}
          ${c.imposto ? linha('var(--g6)', 'Imposto (DAS)', c.imposto) : ''}
          ${c.totalCustos ? linha('var(--g5)', 'Contas fixas CNPJ', c.totalCustos) : ''}
          <div class="grupo-leg">Pessoal</div>
          ${linha('var(--g2)', 'Contas fixas pessoais (CPF)', s.totalFixasCPF)}
          ${linha('var(--g4)', 'Outros gastos do mês', r2(pessoal - s.totalFixasCPF))}
          ${total('Saiu (tudo)', saiu)}</div>
          <small style="color:var(--soft)">Os custos do consultório já estão descontados no ganho líquido; aqui aparecem de novo para somar tudo o que saiu. ${cfg.metaSobra ? `Meta de sobra: ${brl(cfg.metaSobra)} (${sobrou >= cfg.metaSobra ? 'batida ✦' : `faltam ${brl(cfg.metaSobra - sobrou)}`}).` : '<button type="button" class="link-mini" data-cfg-g>definir meta de sobra</button>'}</small>` })}
    </div>
    <div class="grade g-2">
      ${painel({ rot: 'Para onde foi', titulo: 'Gastos por categoria',
        corpo: `<div class="rosca-bloco">${G.rosca(cores, { centro: mini(s.total), sub: 'CPF + CNPJ' })}
          <div class="legenda">${cores.length ? cores.slice(0, 7).map((x) => `<div><i style="background:${x.cor}"></i><span>${esc(x.rotulo)}</span><span class="p">${pct(x.valor, s.total)}%</span></div>`).join('') : '<div class="vazio" style="padding:0;text-align:left">Sem gastos neste mês.</div>'}</div></div>` })}
      ${painel({ rot: 'Quanto sobrou por mês', titulo: 'Últimos 6 meses', corpo: G.barras(barras, { altura: 150 }) })}
    </div>
    ${dicas.map((t) => `<div class="dica"><span>${t}</span></div>`).join('')}
    ${painel({ rot: 'Evolução', titulo: 'Analisar com o Claude',
      corpo: `<p class="sub" style="margin:0">Leva um resumo da evolução do consultório (financeiro e pacientes, sem nomes) para você colar numa conversa com o Claude e pedir análise e sugestões de mudança.</p><button type="button" class="btn pri" data-analise style="align-self:flex-start">Levar para o Claude</button>` })}`;
}
