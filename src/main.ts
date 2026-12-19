import './style.css';
import { acumulado, barrasHorizontais, barrasMensais, desenharTubo, tetoBonito, type Serie } from './graficos';
import { dataBr, decimal, esc, inteiro, km, mesLongo, metros, reais, semAcento } from './formato';
import type { Dados, Servico } from './tipos';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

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

async function iniciar() {
  const d: Dados = await fetch('/dados/universalizacao.json').then((r) => r.json());
  const r = d.relatorio;
  const total1 = d.ano1.resumo['TOTAL'];
  const cron = d.ano2.cronograma;
  const soma2 = (s: Servico, campo: 'quantidade' | 'valor' = 'quantidade') =>
    cron.filter((c) => c.servico === s).reduce((a, c) => a + (c[campo] ?? 0), 0);
  const valor2027 = cron.reduce((a, c) => a + (c.valor ?? 0), 0);

  /* ---------- abertura */
  desenharTubo($('tubo'), total1.rede_m!, soma2('rede'));
  $('carimbo').innerHTML = [
    ['Concessionária', r.concessionaria],
    ['Documento', r.oficio],
    ['Data', dataBr(r.data)],
    ['Período', 'nov/2025 a dez/2027'],
  ].map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');

  /* ---------- quadro de quantidades */
  const linhasQuadro: { nome: string; un: string; a: number; b: number; fmt: (v: number) => string }[] = [
    { nome: 'Rede coletora', un: 'm', a: total1.rede_m!, b: soma2('rede'), fmt: inteiro },
    { nome: 'Linha de recalque', un: 'm', a: total1.recalque_m!, b: soma2('recalque'), fmt: inteiro },
    { nome: 'Ligações de imóveis', un: 'un.', a: total1.ligacoes!, b: soma2('ligacoes'), fmt: inteiro },
    { nome: 'Estações elevatórias', un: 'un.', a: total1.elevatorias!, b: soma2('elevatorias'), fmt: inteiro },
    { nome: 'Valor estimado', un: 'R$ mi', a: d.ano1.financeiro_total / 1e6, b: valor2027 / 1e6, fmt: (v) => decimal(v, 2) },
  ];
  $('quadro').innerHTML = `
    <thead><tr><th scope="col">Serviço</th><th scope="col">Unidade</th>
      <th scope="col" class="n"><span class="traco traco--cheio" aria-hidden="true"></span>Primeiro ano<small>executado</small></th>
      <th scope="col" class="n"><span class="traco traco--tracejado" aria-hidden="true"></span>2027<small>previsto</small></th>
      <th scope="col" class="n">Total</th></tr></thead>
    <tbody>${linhasQuadro.map((l) => `<tr><th scope="row">${esc(l.nome)}<small class="un-m">${esc(l.un)}</small></th><td class="un">${esc(l.un)}</td>
      <td class="n">${esc(l.fmt(l.a))}</td><td class="n">${esc(l.fmt(l.b))}</td><td class="n">${esc(l.fmt(l.a + l.b))}</td></tr>`).join('')}</tbody>
    <caption>Primeiro ano: ${esc(d.ano1.periodo.toLowerCase())}, executado e informado pela concessionária. 2027: cronograma previsto. Valor estimado é a quantidade multiplicada por um preço unitário fixo da concessionária, não o custo apurado da obra.</caption>`;

  /* ---------- primeiro ano */
  $('ano1-periodo').textContent = `${d.ano1.periodo}, segundo o ${r.oficio}.`;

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

  /* ---------- mapa */
  $('fora-mapa').textContent = `${km(d.ano1.rede_fora_do_mapa_m, 2)} de rede foram informados sem um bairro oficial (por exemplo, "Comunidades" ou "Condomínio") e não aparecem no mapa, mas estão na lista de ruas e nos totais.`;
  import('./mapa').then((m) => m.montarMapa($('mapa-tela'), $('legenda-mapa'), $('ranking-bairros'), $('lista-etes'))).catch(() => {
    $('mapa-tela').innerHTML = '<p style="padding:1rem">Não foi possível carregar o mapa. A lista ao lado e a busca de ruas continuam disponíveis.</p>';
  });

  /* ---------- 2027 */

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

  /* ---------- acompanhamento */
  const prevMes = meses.map((m) => cron.filter((c) => c.servico === 'rede' && c.mes === m).reduce((a, c) => a + (c.quantidade ?? 0), 0));
  const realMes = meses.map((m) => d.realizado_2027.find((x) => x.mes === m)?.rede_m ?? null);
  acumulado($('grafico-acomp'), meses, prevMes, realMes);
  $('acomp-aviso').textContent = d.realizado_2027.length
    ? `Realizado atualizado até ${mesLongo(d.realizado_2027.at(-1)!.mes)}, conforme relatório da concessionária.`
    : 'A linha do realizado aparece aqui a partir do primeiro relatório de execução de 2027 enviado pela concessionária.';

  /* ---------- ruas: filtros e ordem ficam no endereço, para compartilhar o link */
  const sel = $<HTMLSelectElement>('filtro-bacia');
  [...new Set([...d.ano1.itens.map((i) => i.bacia), ...d.ano2.logradouros.map((l) => l.bacia)].filter(Boolean) as string[])]
    .sort((a, b) => a.localeCompare(b, 'pt-BR'))
    .forEach((b) => sel.add(new Option(b, b)));
  const busca = $<HTMLInputElement>('busca');
  const estado = lerEstado();
  busca.value = estado.q;
  sel.value = estado.bacia;

  type Coluna<T> = { id: string; nome: string; num?: boolean; valor: (x: T) => string | number | null; html?: (x: T) => string };
  type Item1 = Dados['ano1']['itens'][number];
  type Item2 = Dados['ano2']['logradouros'][number];
  const COLS1: Coluna<Item1>[] = [
    { id: 'logradouro', nome: 'Logradouro', valor: (i) => i.logradouro },
    { id: 'tipo', nome: 'Tipo', valor: (i) => i.tipo },
    { id: 'bairro', nome: 'Bairro informado', valor: (i) => i.bairro_informado },
    { id: 'bacia', nome: 'Bacia', valor: (i) => i.bacia },
    { id: 'rede', nome: 'Rede', num: true, valor: (i) => i.rede_m, html: (i) => metros(i.rede_m) },
    { id: 'ligacoes', nome: 'Ligações', num: true, valor: (i) => i.ligacoes, html: (i) => inteiro(i.ligacoes) },
  ];
  const COLS2: Coluna<Item2>[] = [
    { id: 'logradouro', nome: 'Logradouro', valor: (l) => l.logradouro },
    { id: 'bacia', nome: 'Bacia', valor: (l) => l.bacia },
    { id: 'obs', nome: 'Observação', valor: (l) => l.possivel_repeticao_de ?? '',
      html: (l) => (l.possivel_repeticao_de ? `Parece ser o mesmo que "${esc(l.possivel_repeticao_de)}"` : '') },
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
  $('tabela-ruas').addEventListener('click', (e) => {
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

  /* ---------- dados */
  $('fonte').textContent = `Fonte: ${r.concessionaria}, ${r.oficio}, de ${dataBr(r.data)}, em resposta ao ${r.referencia}, e planilhas anexas (Anexos 2 e 4). Dados atualizados em ${dataBr(r.gerado_em)}.`;
  $('rodape-oficio').textContent = `${r.oficio} (${dataBr(r.data)})`;
  $('observacoes').innerHTML = d.observacoes.map((o) => `<li>${esc(o)}</li>`).join('');
}

iniciar().catch(() => {
  $('conteudo').insertAdjacentHTML('afterbegin', '<p class="aviso" style="margin:1rem">Não foi possível carregar os dados. Recarregue a página; se o problema continuar, baixe os arquivos em "Dados abertos".</p>');
});
