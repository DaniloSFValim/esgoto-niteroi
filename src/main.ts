import './style.css';
import { barrasHorizontais, barrasMensais, curvaAcumulada, desenharTubo, tetoBonito, type Serie } from './graficos';
import { dataBr, decimal, esc, inteiro, km, mesLongo, metros, reais, semAcento } from './formato';
import type { Dados, Painel, Servico } from './tipos';
import { compartilharCartao } from './cartao';
import { faixaMeses, periodo, resumirBacias } from './bacias2027';
import { iniciarPartes, irParaParte } from './partes';

iniciarPartes();

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
/** As duas páginas (início e /numeros) usam este mesmo arquivo: cada bloco só roda se a página o tiver. */
const tem = (id: string) => document.getElementById(id) !== null;

const SERVICOS: { id: Servico; nome: string; fmt: (v: number) => string; eixo: (v: number) => string }[] = [
  { id: 'rede', nome: 'Rede coletora', fmt: metros, eixo: (v) => (v >= 1000 ? `${decimal(v / 1000, v % 1000 ? 1 : 0)} km` : `${inteiro(v)} m`) },
  { id: 'ligacoes', nome: 'Ligações', fmt: (v) => `${inteiro(v)} ligações`, eixo: inteiro },
  { id: 'recalque', nome: 'Linha de recalque', fmt: metros, eixo: (v) => `${inteiro(v)} m` },
  { id: 'elevatorias', nome: 'Elevatórias', fmt: (v) => `${inteiro(v)} ${v === 1 ? 'elevatória' : 'elevatórias'}`, eixo: (v) => (Number.isInteger(v) ? inteiro(v) : '') },
];

function escolha(alvo: HTMLElement, opcoes: { id: string; nome: string }[], atual: string, aoMudar: (id: string) => void) {
  alvo.replaceChildren();
  const botoes = opcoes.map((o) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.textContent = o.nome;
    b.dataset.id = o.id;
    alvo.appendChild(b);
    return b;
  });
  const marcar = (id: string) => botoes.forEach((b) => {
    const sim = b.dataset.id === id;
    b.setAttribute('aria-checked', String(sim));
    b.tabIndex = sim ? 0 : -1;
  });
  botoes.forEach((b, i) => {
    b.addEventListener('click', () => { marcar(b.dataset.id!); aoMudar(b.dataset.id!); });
    b.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      const prox = botoes[(i + d + botoes.length) % botoes.length];
      prox.focus();
      prox.click();
    });
  });
  marcar(atual);
}

/** Marca uma opção de um grupo criado por escolha(), sem disparar o aoMudar. */
function escolhaMarcar(alvo: HTMLElement, id: string) {
  alvo.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
    const sim = b.dataset.id === id;
    b.setAttribute('aria-checked', String(sim));
    b.tabIndex = sim ? 0 : -1;
  });
}

type Estado = { lista: 'ano1' | 'ano2'; q: string; bacia: string; bairro: string; ordem: string; desc: boolean; servico: string };
function lerEstado(): Estado {
  const u = new URLSearchParams(location.search);
  return {
    lista: u.get('lista') === '2027' ? 'ano2' : 'ano1', q: u.get('q') ?? '', bacia: u.get('bacia') ?? '', bairro: u.get('bairro') ?? '',
    ordem: u.get('ordem') ?? 'logradouro', desc: u.get('desc') === '1', servico: u.get('servico') ?? 'rede',
  };
}
function gravarEstado(e: Estado) {
  const u = new URLSearchParams();
  const atual = new URLSearchParams(location.search);
  if (e.lista === 'ano2') u.set('lista', '2027');
  if (e.q) u.set('q', e.q);
  if (e.bacia) u.set('bacia', e.bacia);
  if (e.bairro && e.lista === 'ano1') u.set('bairro', e.bairro);
  if (e.ordem !== 'logradouro') u.set('ordem', e.ordem);
  if (e.desc) u.set('desc', '1');
  const serv = e.servico !== 'rede' ? e.servico : atual.get('servico');
  if (serv && serv !== 'rede') u.set('servico', serv);
  const qs = u.toString();
  history.replaceState(null, '', `${location.pathname}${qs ? `?${qs}` : ''}${location.hash}`);
}

// Relatório em PDF: o seletor só troca o arquivo do link (os PDFs são gerados todo dia junto com o painel).
function seletorRelatorio() {
  document.querySelectorAll<HTMLFormElement>('[data-relatorio]').forEach((f) => {
    const tipo = f.querySelector<HTMLSelectElement>('select[name="tipo"]')!;
    const per = f.querySelector<HTMLSelectElement>('select[name="periodo"]')!;
    const link = f.querySelector<HTMLAnchorElement>('a.baixar-pdf')!;
    const NOMES: Record<string, string> = { inicio: 'desde-o-inicio', '12m': 'ultimos-12-meses', '6m': 'ultimos-6-meses', '3m': 'ultimos-3-meses', '1m': 'ultimo-mes' };
    const aplicar = () => {
      const completo = tipo.value === 'completo';
      link.href = `/relatorio-${completo ? 'completo-' : ''}${per.value}.pdf`;
      link.download = `universalizacao-saneamento-niteroi-${completo ? 'completo' : 'evolucao'}-${NOMES[per.value]}.pdf`;
    };
    tipo.addEventListener('change', aplicar);
    per.addEventListener('change', aplicar);
    f.addEventListener('submit', (e) => e.preventDefault());
    aplicar();
  });
}

async function iniciar() {
  seletorRelatorio();
  const [d, painel] = await Promise.all([
    fetch('/dados/universalizacao.json').then((r) => r.json() as Promise<Dados>),
    fetch('/dados/painel.json').then((r) => (r.ok ? (r.json() as Promise<Painel>) : null)).catch(() => null),
  ]);
  const r = d.relatorio;
  const total1 = d.ano1.resumo['TOTAL'];
  const cron = d.ano2.cronograma;
  const soma2 = (s: Servico, campo: 'quantidade' | 'valor' = 'quantidade') =>
    cron.filter((c) => c.servico === s).reduce((a, c) => a + (c[campo] ?? 0), 0);
  const valor2027 = cron.reduce((a, c) => a + (c.valor ?? 0), 0);

  /* ---------- abertura */
  if (painel) {
    const feito = painel.executado.rede_m!, prog = painel.previsto_programa.rede_m!;
    if (tem('tubo')) desenharTubo($('tubo'), feito, prog - feito, {
      feito: `instalados até ${dataHoraBr(painel.atualizado_em).data}`,
      previsto: `previstos no programa, até ${mesLongo(painel.fim_previsto)}`,
      aria: `${km(feito)} de rede instalados de ${km(prog)} previstos no programa até ${mesLongo(painel.fim_previsto)}.`,
      legenda: `Rede coletora em quilômetros. Traço cheio: instalada desde setembro de 2025. Tracejado: o que falta do programa. Cada círculo marca 10 km. Fonte: painel da concessionária, atualizado em ${dataHoraBr(painel.atualizado_em).data}.`,
    });
    andamento(painel, total1.rede_m!);
  } else {
    if (tem('tubo')) desenharTubo($('tubo'), total1.rede_m!, soma2('rede'), {
      feito: 'instalados no primeiro ano', previsto: 'com o previsto para 2027',
      aria: `${km(total1.rede_m!)} de rede instalados no primeiro ano e mais ${km(soma2('rede'))} previstos para 2027.`,
      legenda: 'Rede coletora em quilômetros. Traço cheio: instalada de novembro de 2025 a dezembro de 2026. Tracejado: prevista para 2027. Cada círculo marca 10 km.',
    });
    if (tem('andamento')) $('andamento').hidden = true;
  }
  if (tem('carimbo')) $('carimbo').innerHTML = [
    ['Concessionária', r.concessionaria],
    ['Publicação', 'SECONSER'],
    ...(painel
      ? [['Painel atualizado em', dataHoraBr(painel.atualizado_em).data], ['Planilhas', `atualizadas em ${dataBr(r.gerado_em)}`]]
      : [['Atualizado em', dataBr(r.gerado_em)], ['Período', 'nov/2025 a dez/2027']]),
  ].map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');

  /* ---------- quadro de quantidades */
  const linhasQuadro: { nome: string; un: string; a: number; b: number; fmt: (v: number) => string }[] = [
    { nome: 'Rede coletora', un: 'm', a: total1.rede_m!, b: soma2('rede'), fmt: inteiro },
    { nome: 'Linha de recalque', un: 'm', a: total1.recalque_m!, b: soma2('recalque'), fmt: inteiro },
    { nome: 'Ligações de imóveis', un: 'un.', a: total1.ligacoes!, b: soma2('ligacoes'), fmt: inteiro },
    { nome: 'Estações elevatórias', un: 'un.', a: total1.elevatorias!, b: soma2('elevatorias'), fmt: inteiro },
    { nome: 'Valor estimado', un: 'R$ mi', a: d.ano1.financeiro_total / 1e6, b: valor2027 / 1e6, fmt: (v) => decimal(v, 2) },
  ];
  if (tem('quadro')) $('quadro').innerHTML = `
    <thead><tr><th scope="col">Serviço</th><th scope="col">Unidade</th>
      <th scope="col" class="n"><span class="traco traco--cheio" aria-hidden="true"></span>Primeiro ano<small>executado</small></th>
      <th scope="col" class="n"><span class="traco traco--tracejado" aria-hidden="true"></span>2027<small>previsto</small></th>
      <th scope="col" class="n">Total</th></tr></thead>
    <tbody>${linhasQuadro.map((l) => `<tr><th scope="row">${esc(l.nome)}<small class="un-m">${esc(l.un)}</small></th><td class="un">${esc(l.un)}</td>
      <td class="n">${esc(l.fmt(l.a))}</td><td class="n">${esc(l.fmt(l.b))}</td><td class="n">${esc(l.fmt(l.a + l.b))}</td></tr>`).join('')}</tbody>
    <caption>Primeiro ano: ${esc(d.ano1.periodo.toLowerCase())}, executado e informado pela concessionária. 2027: cronograma previsto. Valor estimado é a quantidade multiplicada por um preço unitário fixo da concessionária, não o custo apurado da obra.</caption>`;

  /* ---------- primeiro ano (página de números) */
  if (tem('ano1')) {
  $('ano1-periodo').textContent = `${d.ano1.periodo}, segundo a ${r.concessionaria}.`;

  $('tabela-regioes').innerHTML = `
    <thead><tr><th>Região</th><th>Bacia</th><th>Situação</th><th class="n">Rede</th><th class="n">Ligações</th><th class="n">Elevatórias</th><th class="n">Recalque</th></tr></thead>
    <tbody>${d.ano1.regioes.map((g) => `<tr>
      <td>${esc(g.nome)}${g.obs ? `<span class="obs">${esc(g.obs)}</span>` : ''}</td><td>${esc(g.bacia)}</td>
      <td><span class="selo ${g.situacao === 'Concluído' ? 'selo--feito' : 'selo--andamento'}">${esc(g.situacao)}</span></td>
      <td class="n">${metros(g.rede_m)}</td><td class="n">${inteiro(g.ligacoes)}</td><td class="n">${inteiro(g.elevatorias)}</td><td class="n">${metros(g.recalque_m)}</td></tr>`).join('')}</tbody>
    <caption>As regiões são recortes dentro das bacias; seus números não somam o total do ano.</caption>`;

  const fin = d.ano1.financeiro
    .map((f) => ({ ...f, total: f.rede + f.recalque + f.ligacoes + f.elevatorias }))
    .sort((a, b) => b.total - a.total);
  $('fin-ano1-texto').textContent = `${reais(d.ano1.financeiro_total)} no total. É uma estimativa da concessionária (quantidade executada vezes um preço fixo por serviço), não o custo apurado da obra. Condomínios e comunidades aparecem separados das bacias, como na planilha original.`;
  barrasHorizontais($('fin-ano1'), fin.map((f) => ({
    nome: f.grupo, valor: f.total,
    dica: `<strong>${esc(f.grupo)}</strong><div>Rede: ${esc(reais(f.rede))}</div><div>Ligações: ${esc(reais(f.ligacoes))}</div><div>Elevatórias: ${esc(reais(f.elevatorias))}</div><div>Recalque: ${esc(reais(f.recalque))}</div>`,
  })), (v) => reais(v));
  }

  /* ---------- mapa (início) */
  if (tem('mapa-tela')) {
    import('./mapa').then((m) => m.montarMapa($('mapa-tela'), $('legenda-mapa'))).catch(() => {
      $('mapa-tela').innerHTML = '<p style="padding:1rem">Não foi possível carregar o mapa. A busca de ruas continua disponível.</p>';
    });
  }
  /* ---------- bairros e estações (números): listas simples, sem o mapa */
  if (tem('ranking-bairros')) listasBairros(d.ano1.rede_fora_do_mapa_m);

  /* ---------- início: sua rua e 2027 */
  if (tem('busca-rapida')) buscaRapida(d);
  // início: "Ver as ruas deste bairro" no mapa abre um cartão com as ruas, sobre o próprio mapa
  if (tem('mapa-tela') && !tem('tabela-ruas')) {
    window.addEventListener('ver-bairro', async (e) => {
      const bairro = (e as CustomEvent<string>).detail;
      // a planilha repete o logradouro quando muda o tipo (rua, condomínio): uma linha por nome
      const por = new Map<string, { rede: number; lig: number }>();
      for (const i of d.ano1.itens) if (i.bairro === bairro) {
        const v = por.get(i.logradouro) ?? { rede: 0, lig: 0 };
        v.rede += i.rede_m ?? 0; v.lig += i.ligacoes ?? 0;
        por.set(i.logradouro, v);
      }
      const ruas = [...por.entries()].sort((a, b) => b[1].rede - a[1].rede || a[0].localeCompare(b[0], 'pt-BR'));
      const m = await import('./mapa');
      await m.mostrarRuasBairro(bairro, ruas.map(([nome, v]) => ({
        nome,
        valor: v.rede ? metros(v.rede) : v.lig ? `${inteiro(v.lig)} lig.` : 'sem quantidade',
        selo: 'Rede instalada no primeiro ano',
        texto: [v.rede ? `${metros(v.rede)} de rede` : '', v.lig ? `${inteiro(v.lig)} ${v.lig === 1 ? 'ligação' : 'ligações'}` : '', bairro].filter(Boolean).join(' · '),
      })));
    });
  }
  if (tem('bacias-2027')) resumo2027(d);

  /* ---------- 2027 (números) */
  if (tem('ano2')) {

  const bacias = [...new Set(cron.map((c) => c.bacia))];
  const meses = d.ano2.meses;
  const desenhar2027 = (s: Servico) => {
    const def = SERVICOS.find((x) => x.id === s)!;
    const serie: Serie[] = meses.map((m) => {
      const doMes = cron.filter((c) => c.servico === s && c.mes === m);
      return { mes: m, valor: doMes.reduce((a, c) => a + (c.quantidade ?? 0), 0), detalhe: doMes.map((c) => ({ nome: c.bacia, valor: c.quantidade ?? 0 })) };
    });
    barrasMensais($('grafico-mensal'), serie, {
      unidade: def.eixo, titulo: `${def.nome} prevista por mês em 2027, todas as bacias`,
      legenda: `${def.nome}, total previsto por mês em todas as bacias (${def.fmt(soma2(s))} no ano). Produtividade assumida pela concessionária: ${d.ano2.premissas[s]}. Passe o cursor ou o foco sobre um mês para ver cada bacia.`,
    });
    const porBacia = bacias.map((b) => ({ b, serie: meses.map((m) => ({ mes: m, valor: cron.find((c) => c.servico === s && c.mes === m && c.bacia === b)?.quantidade ?? 0 })) }));
    const teto = tetoBonito(Math.max(...porBacia.flatMap((p) => p.serie.map((x) => x.valor))));
    const mult = $('multiplos');
    mult.replaceChildren();
    for (const p of porBacia.sort((a, b) => b.serie.reduce((s1, x) => s1 + x.valor, 0) - a.serie.reduce((s1, x) => s1 + x.valor, 0))) {
      const tot = p.serie.reduce((a, x) => a + x.valor, 0);
      const ativos = p.serie.filter((x) => x.valor > 0);
      const wrap = document.createElement('div');
      wrap.innerHTML = `<h4>${esc(p.b)}</h4><p>${esc(def.fmt(tot))}${ativos.length ? `, de ${esc(mesLongo(ativos[0].mes).split(' de ')[0])} a ${esc(mesLongo(ativos.at(-1)!.mes).split(' de ')[0])}` : ''}</p>`;
      const fig = document.createElement('figure');
      fig.className = 'grafico';
      wrap.appendChild(fig);
      mult.appendChild(wrap);
      barrasMensais(fig, p.serie, { unidade: def.eixo, titulo: `${def.nome} prevista por mês, bacia ${p.b}`, teto, compacto: true });
    }
  };
  const servicoInicial = (SERVICOS.some((x) => x.id === lerEstado().servico) ? lerEstado().servico : 'rede') as Servico;
  escolha($('escolha-servico'), SERVICOS, servicoInicial, (id) => {
    desenhar2027(id as Servico);
    const e = lerEstado(); e.servico = id; gravarEstado(e);
  });
  desenhar2027(servicoInicial);

  const nLog = (b: string) => d.ano2.logradouros.filter((l) => l.bacia === b && !l.possivel_repeticao_de).length;
  const linhaBacia = (b: string) => {
    const q = (s: Servico) => cron.filter((c) => c.bacia === b && c.servico === s).reduce((a, c) => a + (c.quantidade ?? 0), 0);
    const v = cron.filter((c) => c.bacia === b).reduce((a, c) => a + (c.valor ?? 0), 0);
    return { b, rede: q('rede'), lig: q('ligacoes'), elev: q('elevatorias'), rec: q('recalque'), v, n: nLog(b) };
  };
  const linhas = bacias.map(linhaBacia).sort((a, b) => b.v - a.v);
  const tot = linhas.reduce((a, l) => ({ rede: a.rede + l.rede, lig: a.lig + l.lig, elev: a.elev + l.elev, rec: a.rec + l.rec, v: a.v + l.v, n: a.n + l.n }), { rede: 0, lig: 0, elev: 0, rec: 0, v: 0, n: 0 });
  $('tabela-bacias-2027').innerHTML = `
    <thead><tr><th>Bacia</th><th class="n">Rede</th><th class="n">Ligações</th><th class="n">Elevatórias</th><th class="n">Recalque</th><th class="n">Logradouros</th><th class="n">Valor estimado</th></tr></thead>
    <tbody>${linhas.map((l) => `<tr><td>${esc(l.b)}</td><td class="n">${metros(l.rede)}</td><td class="n">${inteiro(l.lig)}</td><td class="n">${inteiro(l.elev)}</td><td class="n">${metros(l.rec)}</td><td class="n">${inteiro(l.n)}</td><td class="n">${reais(l.v)}</td></tr>`).join('')}</tbody>
    <tfoot><tr><td>Total</td><td class="n">${metros(tot.rede)}</td><td class="n">${inteiro(tot.lig)}</td><td class="n">${inteiro(tot.elev)}</td><td class="n">${metros(tot.rec)}</td><td class="n">${inteiro(tot.n)}</td><td class="n">${reais(tot.v)}</td></tr></tfoot>
    <caption>Logradouros: nomes distintos na lista da concessionária, sem contar grafias repetidas. Valor estimado: quantidade vezes preço unitário fixo, informado pela concessionária.</caption>`;
  }

  /* ---------- ruas (números): filtros e ordem ficam no endereço, para compartilhar o link */
  if (tem('tabela-ruas')) tabelaRuas(d);

  /* ---------- dados */
  if (tem('fonte')) $('fonte').textContent = `Fonte: dados enviados oficialmente pela ${r.concessionaria} (concessionária) à Prefeitura de Niterói. Planilhas atualizadas em ${dataBr(r.gerado_em)}${painel ? `; painel em ${dataHoraBr(painel.atualizado_em).data}` : ''}.`;
  if (tem('observacoes')) $('observacoes').innerHTML = d.observacoes.map((o) => `<li>${esc(o)}</li>`).join('');
}

function tabelaRuas(d: Dados) {
  const sel = $<HTMLSelectElement>('filtro-bacia');
  [...new Set([...d.ano1.itens.map((i) => i.bacia), ...d.ano2.logradouros.map((l) => l.bacia)].filter(Boolean) as string[])]
    .sort((a, b) => a.localeCompare(b, 'pt-BR'))
    .forEach((b) => sel.add(new Option(b, b)));
  const busca = $<HTMLInputElement>('busca');
  const estado = lerEstado();
  busca.value = estado.q;
  sel.value = estado.bacia;

  type Coluna<T> = { id: string; nome: string; num?: boolean; semOrdem?: boolean; valor: (x: T) => string | number | null; html?: (x: T) => string };
  type Item1 = Dados['ano1']['itens'][number];
  type Item2 = Dados['ano2']['logradouros'][number];
  const COLS1: Coluna<Item1>[] = [
    { id: 'logradouro', nome: 'Logradouro', valor: (i) => i.logradouro },
    { id: 'tipo', nome: 'Tipo', valor: (i) => i.tipo },
    { id: 'bairro', nome: 'Bairro informado', valor: (i) => i.bairro_informado },
    { id: 'bacia', nome: 'Bacia', valor: (i) => i.bacia },
    { id: 'rede', nome: 'Rede', num: true, valor: (i) => i.rede_m, html: (i) => metros(i.rede_m) },
    { id: 'ligacoes', nome: 'Ligações', num: true, valor: (i) => i.ligacoes, html: (i) => inteiro(i.ligacoes) },
    { id: 'cartao', nome: 'Compartilhar', semOrdem: true, valor: () => null,
      html: (i) => `<button type="button" class="partilhar" data-lista="ano1" data-k="${d.ano1.itens.indexOf(i)}" aria-label="Gerar cartão de ${esc(i.logradouro)} para compartilhar">Cartão</button>` },
  ];
  const COLS2: Coluna<Item2>[] = [
    { id: 'logradouro', nome: 'Logradouro', valor: (l) => l.logradouro },
    { id: 'bacia', nome: 'Bacia', valor: (l) => l.bacia },
    { id: 'obs', nome: 'Observação', valor: (l) => l.possivel_repeticao_de ?? '',
      html: (l) => (l.possivel_repeticao_de ? `Parece ser o mesmo que "${esc(l.possivel_repeticao_de)}"` : '') },
    { id: 'cartao', nome: 'Compartilhar', semOrdem: true, valor: () => null,
      html: (l) => `<button type="button" class="partilhar" data-lista="ano2" data-k="${d.ano2.logradouros.indexOf(l)}" aria-label="Gerar cartão de ${esc(l.logradouro)} para compartilhar">Cartão</button>` },
  ];

  function tabelaOrdenavel<T>(cols: Coluna<T>[], itens: T[]) {
    const col = cols.find((c) => c.id === estado.ordem) ?? cols[0];
    const sinal = estado.desc ? -1 : 1;
    const ordenados = [...itens].sort((x, y) => {
      const a = col.valor(x), b = col.valor(y);
      if (a == null || a === '') return 1;
      if (b == null || b === '') return -1;
      return (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), 'pt-BR')) * sinal;
    });
    const cab = cols.map((c) => {
      if (c.semOrdem) return `<th class="${c.num ? 'n' : ''}"><span class="visualmente-oculto">${esc(c.nome)}</span></th>`;
      const ativa = c.id === col.id;
      const sort = ativa ? (estado.desc ? 'descending' : 'ascending') : 'none';
      return `<th class="${c.num ? 'n' : ''}" aria-sort="${sort}"><button type="button" class="ordenar" data-col="${c.id}">${esc(c.nome)}<span aria-hidden="true">${ativa ? (estado.desc ? ' ▼' : ' ▲') : ''}</span></button></th>`;
    }).join('');
    const corpo = ordenados.map((x) => `<tr>${cols.map((c) => `<td class="${c.num ? 'n' : ''}">${c.html ? c.html(x) : esc(c.valor(x) ?? '–')}</td>`).join('')}</tr>`).join('');
    return { html: `<thead><tr>${cab}</tr></thead><tbody>${corpo}</tbody>`, n: ordenados.length };
  }

  const chip = $('filtro-bairro');
  const renderRuas = () => {
    const q = semAcento(busca.value.trim());
    const b = sel.value;
    const tabela = $('tabela-ruas');
    estado.q = busca.value.trim();
    estado.bacia = b;
    chip.hidden = !estado.bairro || estado.lista !== 'ano1';
    chip.querySelector('span')!.textContent = `Bairro: ${estado.bairro}`;
    if (estado.lista === 'ano1') {
      const itens = d.ano1.itens.filter((i) => (!b || i.bacia === b) && (!estado.bairro || i.bairro === estado.bairro)
        && (!q || semAcento(`${i.logradouro} ${i.bairro_informado ?? ''} ${i.bacia ?? ''}`).includes(q)));
      const t = tabelaOrdenavel(COLS1, itens);
      tabela.innerHTML = t.html;
      $('ruas-contagem').textContent = `${t.n} ${t.n === 1 ? 'item executado' : 'itens executados'} no primeiro ano.`;
    } else {
      const itens = d.ano2.logradouros.filter((l) => (!b || l.bacia === b) && (!q || semAcento(`${l.logradouro} ${l.bacia}`).includes(q)));
      const t = tabelaOrdenavel(COLS2, itens);
      tabela.innerHTML = t.html;
      $('ruas-contagem').textContent = `${t.n} ${t.n === 1 ? 'logradouro previsto' : 'logradouros previstos'} para 2027. A concessionária não informou quantidade por logradouro, nem o bairro.`;
    }
    if (!tabela.querySelector('tbody tr')) tabela.querySelector('tbody')!.innerHTML = '<tr><td colspan="6">Nenhum resultado. Tente só parte do nome, sem "Rua" ou "Travessa", ou escolha "Todas" as bacias.</td></tr>';
    gravarEstado(estado);
  };
  $('tabela-ruas').addEventListener('click', async (e) => {
    const cartao = (e.target as HTMLElement).closest<HTMLButtonElement>('button.partilhar');
    if (cartao) {
      await gerarCartao(cartao, d);
      return;
    }
    const bt = (e.target as HTMLElement).closest<HTMLButtonElement>('button.ordenar');
    if (!bt) return;
    const id = bt.dataset.col!;
    estado.desc = estado.ordem === id ? !estado.desc : ['rede', 'ligacoes'].includes(id);
    estado.ordem = id;
    renderRuas();
    $('tabela-ruas').querySelector<HTMLButtonElement>(`button[data-col="${id}"]`)?.focus();
  });
  escolha($('escolha-lista'), [{ id: 'ano1', nome: 'Feitos no primeiro ano' }, { id: 'ano2', nome: 'Previstos para 2027' }], estado.lista, (id) => {
    estado.lista = id as 'ano1' | 'ano2';
    estado.ordem = 'logradouro';
    estado.desc = false;
    renderRuas();
  });
  chip.querySelector('button')!.addEventListener('click', () => { estado.bairro = ''; renderRuas(); busca.focus(); });
  busca.addEventListener('input', renderRuas);
  sel.addEventListener('change', renderRuas);
  // o mapa pede: "ver as ruas deste bairro"
  window.addEventListener('ver-bairro', (e) => {
    estado.bairro = (e as CustomEvent<string>).detail;
    estado.lista = 'ano1';
    busca.value = '';
    sel.value = '';
    escolhaMarcar($('escolha-lista'), 'ano1');
    renderRuas();
    $('ruas').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    $('ruas-contagem').focus();
  });
  renderRuas();
}

/** Hora do painel em Brasília (o painel informa em UTC). */
function dataHoraBr(iso: string) {
  const dt = new Date(iso);
  const f = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', ...o }).format(dt);
  return { data: f({ day: '2-digit', month: '2-digit', year: 'numeric' }), hora: f({ hour: '2-digit', minute: '2-digit' }).replace(':', 'h') };
}

function andamento(p: Painel, redePlanilha: number) {
  const quando = dataHoraBr(p.atualizado_em);
  if (tem('and-nota')) $('and-nota').innerHTML = `Números do <a href="${esc(p.link)}" rel="noopener" target="_blank">painel público da concessionária</a>, atualizado em ${esc(quando.data)} às ${esc(quando.hora)}. Esta página lê o painel todos os dias.`;
  const feito = p.executado.rede_m ?? 0, prog = p.previsto_programa.rede_m ?? 0;

  /* início: uma frase, a curva e a corrida das bacias */
  if (tem('and-frase')) {
    const ult = [...p.mensal].reverse().find((x) => x.executado_m != null);
    const atraso = ult && ult.previsto_m > ult.executado_m!
      ? ` Pelo cronograma da própria concessionária, deveriam ser ${km(ult.previsto_m)} até ${mesLongo(ult.mes)}.`
      : '';
    $('and-frase').innerHTML = `<strong>${esc(km(feito))}</strong> de rede coletora instalados desde setembro de 2025, ${esc(decimal((feito / prog) * 100, 0))}% dos ${esc(km(prog, 0))} previstos até ${esc(mesLongo(p.fim_previsto))}.${esc(atraso)}`;
  }
  if (tem('grafico-curva')) {
    curvaAcumulada($('grafico-curva'), p.mensal);
    matchMedia('(max-width: 640px)').addEventListener('change', () => curvaAcumulada($('grafico-curva'), p.mensal));
  }
  if (tem('corrida')) corrida(p);

  /* números: tabelas */
  if (!tem('regua')) return;
  const itens: { nome: string; un: string; k: keyof Painel['executado'] }[] = [
    { nome: 'Rede coletora', un: 'm', k: 'rede_m' },
    { nome: 'Ligações de imóveis', un: 'un.', k: 'ligacoes' },
    { nome: 'Linha de recalque', un: 'm', k: 'recalque_m' },
    { nome: 'Estações elevatórias', un: 'un.', k: 'elevatorias' },
  ];
  $('regua').innerHTML = `
    <thead><tr><th scope="col">Serviço</th><th scope="col" class="n">Executado</th><th scope="col" class="n">Previsto no programa</th><th scope="col">Avanço</th></tr></thead>
    <tbody>${itens.map((i) => {
      const a = p.executado[i.k] ?? 0, b = p.previsto_programa[i.k] ?? 0, pc = b ? (a / b) * 100 : 0;
      return `<tr><th scope="row">${esc(i.nome)}<small class="un-m">${esc(i.un)}</small></th><td class="n">${inteiro(a)}</td><td class="n">${inteiro(b)}</td>
        <td><span class="regua"><span class="regua__barra" aria-hidden="true"><span style="width:${Math.min(100, pc)}%"></span></span><span class="regua__pc">${esc(decimal(pc, 1))}%<small> de ${inteiro(b)}</small></span></span></td></tr>`;
    }).join('')}</tbody>
    <caption>Previsto no programa: total da universalização até ${esc(mesLongo(p.fim_previsto))}, segundo o painel.</caption>`;

  const tot = p.por_bacia.reduce((a, b) => ({ r: a.r + b.rede_m, l: a.l + b.ligacoes, c: a.c + (b.recalque_m ?? 0) }), { r: 0, l: 0, c: 0 });
  $('tabela-bacias-painel').innerHTML = `
    <thead><tr><th scope="col">Bacia</th><th scope="col" class="n">Rede coletora</th><th scope="col" class="n">Ligações</th><th scope="col" class="n">Linha de recalque</th></tr></thead>
    <tbody>${p.por_bacia.map((b) => `<tr><td>${esc(b.bacia)}</td><td class="n">${metros(b.rede_m)}</td><td class="n">${inteiro(b.ligacoes)}</td><td class="n">${metros(b.recalque_m)}</td></tr>`).join('')}</tbody>
    <tfoot><tr><td>Total</td><td class="n">${metros(tot.r)}</td><td class="n">${inteiro(tot.l)}</td><td class="n">${metros(tot.c)}</td></tr></tfoot>
    <caption>Executado desde setembro de 2025. Traço (–): a bacia não tem linha de recalque registrada no painel.</caption>`;

  const dif = Math.abs(feito - redePlanilha);
  $('and-aviso').textContent = dif >= 1
    ? `O painel é atualizado com frequência e pode diferir das planilhas consolidadas que a concessionária enviou à Prefeitura, usadas nas seções abaixo. Hoje a diferença na rede coletora é de ${metros(dif)} (${metros(feito)} no painel e ${metros(redePlanilha)} nas planilhas).`
    : 'O painel é atualizado com frequência; as seções abaixo usam as planilhas consolidadas que a concessionária enviou à Prefeitura.';
}

/** Rede executada por bacia, mês a mês: as barras crescem quando a seção aparece, e dá para voltar a qualquer mês. */
function corrida(p: Painel) {
  const meses = [...new Set(p.por_bacia.flatMap((b) => b.mensal.map((m) => m.mes)))].sort();
  const valor = (b: Painel['por_bacia'][number], i: number) => {
    let v = 0;
    for (const m of b.mensal) if (m.mes <= meses[i]) v = m.executado_m;
    return v;
  };
  // a ordem é a do total final e não muda durante a animação: cada bacia fica sempre na mesma linha
  const bacias = [...p.por_bacia].sort((a, b) => b.rede_m - a.rede_m);
  const max = Math.max(...bacias.map((b) => b.rede_m));
  const lista = $('corrida');
  lista.innerHTML = bacias.map((b) => `<li><span class="corrida__nome">${esc(b.bacia)}</span><span class="corrida__valor"></span><span class="corrida__trilho"><span class="corrida__barra"></span></span></li>`).join('');
  const linhas = [...lista.children] as HTMLElement[];
  const faixa = $<HTMLInputElement>('mes');
  const rotulo = $('mes-rotulo');
  const botao = $<HTMLButtonElement>('tocar');
  faixa.max = String(meses.length - 1);
  const mostrar = (i: number) => {
    faixa.value = String(i);
    rotulo.textContent = mesLongo(meses[i]);
    faixa.setAttribute('aria-valuetext', mesLongo(meses[i]));
    let total = 0;
    bacias.forEach((b, k) => {
      const v = valor(b, i);
      total += v;
      (linhas[k].querySelector('.corrida__barra') as HTMLElement).style.width = `${(v / max) * 100}%`;
      linhas[k].querySelector('.corrida__valor')!.textContent = km(v);
    });
    lista.dataset.total = km(total);
  };
  let timer = 0;
  const parar = () => { clearInterval(timer); timer = 0; botao.textContent = '▶ Mês a mês'; botao.setAttribute('aria-label', 'Mostrar a obra mês a mês'); };
  const tocar = () => {
    if (timer) return parar();
    let i = Number(faixa.value) >= meses.length - 1 ? 0 : Number(faixa.value);
    mostrar(i);
    botao.textContent = '❚❚ Pausar';
    botao.setAttribute('aria-label', 'Pausar');
    timer = window.setInterval(() => {
      i += 1;
      if (i >= meses.length) return parar();
      mostrar(i);
    }, 1000);
  };
  botao.addEventListener('click', tocar);
  faixa.addEventListener('input', () => { parar(); mostrar(Number(faixa.value)); });
  // uma vez, quando a seção entra na tela, a obra cresce do primeiro mês até hoje
  // (quem prefere menos movimento, ou navegador sem IntersectionObserver, vê direto o mês atual)
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches && 'IntersectionObserver' in window) {
    mostrar(0);
    const obs = new IntersectionObserver((e) => {
      if (!e[0].isIntersecting) return;
      obs.disconnect();
      tocar();
    }, { threshold: 0.4 });
    obs.observe(lista);
  } else mostrar(meses.length - 1);
}

function dadosCartao(d: Dados, lista: 'ano1' | 'ano2', k: number) {
  const base = `${location.origin}/`;
  if (lista === 'ano1') {
    const i = d.ano1.itens[k];
    const partes = [i.rede_m ? `${metros(i.rede_m)} de rede coletora` : '', i.ligacoes ? `${inteiro(i.ligacoes)} ${i.ligacoes === 1 ? 'ligação' : 'ligações'}` : ''].filter(Boolean);
    return { logradouro: i.logradouro, situacao: 'executado' as const, linha1: `${partes.join(' e ') || 'Rede instalada'}, de novembro de 2025 a dezembro de 2026.`,
      linha2: [i.bairro_informado && `Bairro ${i.bairro_informado}`, i.bacia && `Bacia ${i.bacia}`].filter(Boolean).join('. ') + '.', link: base };
  }
  const l = d.ano2.logradouros[k];
  return { logradouro: l.logradouro, situacao: 'previsto' as const, linha1: 'Está na lista da concessionária para receber rede em 2027.', linha2: `Bacia ${l.bacia}. O cronograma pode mudar durante a obra.`, link: base };
}

async function gerarCartao(botao: HTMLButtonElement, d: Dados) {
  const dados = dadosCartao(d, botao.dataset.lista as 'ano1' | 'ano2', Number(botao.dataset.k));
  const texto = botao.textContent;
  botao.textContent = 'Gerando…';
  botao.disabled = true;
  try {
    const r = await compartilharCartao(dados);
    botao.textContent = r === 'baixado' ? 'Baixado' : texto;
  } catch {
    botao.textContent = 'Falhou, tente de novo';
  } finally {
    botao.disabled = false;
    setTimeout(() => { botao.textContent = texto; }, 2500);
  }
}

/** Início: uma caixa de busca, poucos resultados, e cada um leva a rua ao mapa. */
function buscaRapida(d: Dados) {
  type Achado = { nome: string; lista: 'ano1' | 'ano2'; k: number; chave: string; ordem: number; texto: string; selo: string; dica: string | null };
  const todos: Achado[] = [
    ...d.ano1.itens.map((i, k) => ({
      nome: i.logradouro, lista: 'ano1' as const, k, chave: semAcento(i.logradouro), ordem: -(i.rede_m ?? 0),
      selo: 'Rede instalada no primeiro ano',
      texto: [i.rede_m ? `${metros(i.rede_m)} de rede` : '', i.ligacoes ? `${inteiro(i.ligacoes)} ${i.ligacoes === 1 ? 'ligação' : 'ligações'}` : '', i.bairro_informado ?? i.bacia ?? ''].filter(Boolean).join(' · '),
      dica: i.bairro ?? i.bacia,
    })),
    ...d.ano2.logradouros.flatMap((l, k) => (l.possivel_repeticao_de ? [] : [{
      nome: l.logradouro, lista: 'ano2' as const, k, chave: semAcento(l.logradouro), ordem: 1,
      selo: 'Prevista para 2027', texto: `Bacia ${l.bacia}`, dica: l.bacia,
    }])),
  ];
  const campo = $<HTMLInputElement>('busca-rapida');
  const status = $('busca-status');
  const ul = $('achados');
  const MAX = 6;
  const render = () => {
    const q = semAcento(campo.value.trim());
    const u = new URL(location.href);
    if (q) u.searchParams.set('rua', campo.value.trim()); else u.searchParams.delete('rua');
    history.replaceState(null, '', u);
    if (q.length < 3) {
      ul.replaceChildren();
      status.textContent = q ? 'Digite pelo menos 3 letras.' : '';
      return;
    }
    const achados = todos.filter((a) => a.chave.includes(q)).sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome, 'pt-BR'));
    if (!achados.length) {
      ul.replaceChildren();
      status.textContent = 'Nenhuma rua com esse nome na lista da concessionária. A lista traz as ruas com obra no primeiro ano e as previstas para 2027. Tente só uma parte do nome.';
      return;
    }
    status.innerHTML = achados.length > MAX
      ? `${achados.length} resultados. Mostrando os ${MAX} primeiros; <a href="/numeros?q=${encodeURIComponent(campo.value.trim())}#ruas">ver todos na lista completa</a>.`
      : `${achados.length} ${achados.length === 1 ? 'resultado' : 'resultados'}.`;
    ul.innerHTML = achados.slice(0, MAX).map((a) => `<li class="achado achado--${a.lista}">
      <div><strong>${esc(a.nome)}</strong><span class="achado__selo">${esc(a.selo)}</span><span class="achado__texto">${esc(a.texto)}</span></div>
      <div class="achado__acoes">
        <button type="button" class="botao" data-acao="mapa" data-nome="${esc(a.nome)}" data-dica="${esc(a.dica ?? '')}">Ver no mapa</button>
        <button type="button" class="partilhar" data-lista="${a.lista}" data-k="${a.k}" aria-label="Gerar cartão de ${esc(a.nome)} para compartilhar">Cartão</button>
      </div></li>`).join('');
  };
  ul.addEventListener('click', async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!b) return;
    if (b.classList.contains('partilhar')) return gerarCartao(b, d);
    irParaParte('mapa'); // a parte do mapa abre já; o mapa termina de carregar em seguida
    const m = await import('./mapa');
    const li = b.closest('li')!;
    const ok = await m.destacarRua(b.dataset.nome!, b.dataset.dica || null, {
      selo: li.querySelector('.achado__selo')?.textContent ?? '', texto: li.querySelector('.achado__texto')?.textContent ?? '',
      voltar: () => { irParaParte('rua'); li.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); b.focus({ preventScroll: true }); },
    });
    if (!ok) { irParaParte('rua'); b.textContent = 'Fora do mapa de ruas'; b.disabled = true; }
  });
  campo.value = new URLSearchParams(location.search).get('rua') ?? '';
  campo.addEventListener('input', render);
  render();
}

/** Início: 2027 em uma frase e um gráfico. */
function resumo2027(d: Dados) {
  const cron = d.ano2.cronograma;
  const soma = (s: Servico, b?: string) => cron.filter((c) => c.servico === s && (!b || c.bacia === b)).reduce((a, c) => a + (c.quantidade ?? 0), 0);
  const bacias = [...new Set(cron.map((c) => c.bacia))].filter((b) => soma('rede', b) > 0);
  $('frase-2027').innerHTML = `A concessionária prevê mais <strong>${esc(km(soma('rede')))}</strong> de rede coletora e ${esc(inteiro(soma('ligacoes')))} ligações de imóveis em 2027, em ${bacias.length} bacias.`;
  calendario2027(d);
}

/** Calendário de 2027: uma linha por bacia, com os meses de obra de rede; mais forte = mais rede no mês. */
function calendario2027(d: Dados) {
  const meses = d.ano2.meses;
  const bacias = resumirBacias(meses, d.ano2.cronograma, d.ano2.logradouros)
    .sort((a, b) => a.ativos[0].localeCompare(b.ativos[0]) || b.rede - a.rede);
  const teto = Math.max(...bacias.flatMap((b) => b.porMes));
  const alvo = $('bacias-2027');
  alvo.className = 'calendario';
  alvo.innerHTML = `<table>
    <caption class="visualmente-oculto">Meses com obra de rede coletora prevista em 2027, por bacia</caption>
    <thead><tr><th scope="col">Bacia</th><th scope="col"><span class="visualmente-oculto">Meses de obra</span>${faixaMeses(meses, meses.map(() => 0), 1, true)}</th><th scope="col" class="n">Rede</th></tr></thead>
    <tbody>${bacias.map((b) => `<tr>
      <th scope="row"><button type="button" class="calendario__bacia" data-bacia="${esc(b.bacia)}" aria-label="Ver a bacia ${esc(b.bacia)} no mapa">${esc(b.bacia)}</button></th>
      <td><span class="visualmente-oculto">${esc(periodo(b.ativos))}</span>${faixaMeses(meses, b.porMes, teto)}</td>
      <td class="n">${esc(km(b.rede))}</td></tr>`).join('')}</tbody>
  </table>
  <p class="calendario__nota">Toque numa bacia para ver no mapa o que já foi feito e o que vem. Quanto mais forte o mês, mais rede prevista.</p>`;
  alvo.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-bacia]');
    if (b) window.dispatchEvent(new CustomEvent('ir-para', { detail: `bacia:${b.dataset.bacia}` }));
  });
}

/** Números: bairros e estações de tratamento em listas simples. */
async function listasBairros(foraDoMapa: number) {
  $('fora-mapa').textContent = `${km(foraDoMapa, 2)} de rede foram informados sem um bairro oficial (por exemplo, "Comunidades" ou "Condomínio") e entram na lista de ruas e nos totais, mas não aqui.`;
  const [bairros, etes] = await Promise.all([fetch('/dados/bairros.geojson').then((r) => r.json()), fetch('/dados/etes.geojson').then((r) => r.json())]);
  const com = (bairros.features as { properties: { nome: string; rede_m: number } }[]).map((f) => f.properties).filter((p) => p.rede_m > 0).sort((a, b) => b.rede_m - a.rede_m);
  const max = com[0]?.rede_m ?? 1;
  $('ranking-bairros').innerHTML = com.map((p) => `<li><span>${esc(p.nome)}</span><span>${esc(km(p.rede_m, 2))}</span><span class="barra" style="width:${(p.rede_m / max) * 100}%"></span></li>`).join('');
  $('lista-etes').innerHTML = (etes.features as { properties: { nome: string; capacidade: string | null; atende: string | null } }[])
    .map((f) => `<li><span>${esc(f.properties.nome)}</span><span>${esc(f.properties.capacidade ?? '')}</span>${f.properties.atende ? `<small>Atende: ${esc(f.properties.atende)}</small>` : ''}</li>`).join('');
}

/** Os números em destaque contam até o valor quando aparecem na tela (uma vez). */
function contarAoVer(raiz: ParentNode = document) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
  const nf = (c: number) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c });
  raiz.querySelectorAll<HTMLElement>('.frase strong').forEach((el) => {
    const m = el.textContent!.match(/^([\d.]+)(?:,(\d+))?(.*)$/);
    if (!m) return;
    const casas = m[2]?.length ?? 0;
    const alvo = Number(`${m[1].replace(/\./g, '')}.${m[2] ?? 0}`);
    const final = el.textContent!;
    // o leitor de tela lê sempre o valor final; só o número visível conta
    el.style.minWidth = `${el.offsetWidth}px`;
    el.style.display = 'inline-block';
    el.innerHTML = `<span aria-hidden="true"></span><span class="visualmente-oculto">${esc(final)}</span>`;
    const vis = el.firstElementChild as HTMLElement;
    vis.textContent = `${nf(casas).format(0)}${m[3]}`;
    const obs = new IntersectionObserver((e) => {
      if (!e[0].isIntersecting) return;
      obs.disconnect();
      const t0 = performance.now(), dur = 2000;
      const passo = (t: number) => {
        const k = Math.min(1, (t - t0) / dur), v = alvo * (1 - (1 - k) ** 3);
        vis.textContent = k < 1 ? `${nf(casas).format(v)}${m[3]}` : final;
        if (k < 1) requestAnimationFrame(passo);
      };
      requestAnimationFrame(passo);
    }, { threshold: 0.6 });
    obs.observe(el);
  });
}

/** Blocos aparecem suavemente quando entram na tela, uma vez. Quem prefere menos movimento vê tudo parado. */
function revelarAoRolar() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
  const alvos = [...document.querySelectorAll<HTMLElement>('.secao__cab, .secao .grafico, .corrida__controle, .tabela, .ranking, .calendario, .parte__seguir')];
  const obs = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) { e.target.classList.add('visto'); obs.unobserve(e.target); }
  }, { rootMargin: '0px 0px -6% 0px' });
  for (const el of alvos) {
    // o que já está na tela ao abrir fica visível de imediato
    if (el.getBoundingClientRect().top < innerHeight) continue;
    el.classList.add('revela');
    obs.observe(el);
  }
  document.documentElement.classList.add('js');
}

/** O menu marca a seção que está na tela. */
function marcarSecaoAtual() {
  if (document.body.classList.contains('em-partes')) return; // o menu já marca a parte
  const links = [...document.querySelectorAll<HTMLAnchorElement>('.topo__nav a[href^="#"]')];
  const alvos = links.map((a) => document.getElementById(a.hash.slice(1))).filter(Boolean) as HTMLElement[];
  if (!alvos.length || !('IntersectionObserver' in window)) return;
  const obs = new IntersectionObserver((es) => {
    for (const e of es) {
      if (!e.isIntersecting) continue;
      links.forEach((a) => a.setAttribute('aria-current', String(a.hash === `#${e.target.id}`)));
    }
  }, { rootMargin: '-45% 0px -50% 0px' });
  alvos.forEach((s) => obs.observe(s));
}

iniciar().then(() => { contarAoVer(); marcarSecaoAtual(); revelarAoRolar(); }).catch(() => {
  $('conteudo').insertAdjacentHTML('afterbegin', '<p class="aviso" style="margin:1rem">Não foi possível carregar os dados. Recarregue a página em alguns instantes.</p>');
});
