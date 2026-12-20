// Gera os relatórios em PDF do site, na hora da publicação (npm run build), sem guardar no repositório.
// Dois conteúdos (completo = evolução do período + todas as informações; só a evolução) × cinco períodos:
//   dist/relatorio-completo-{1m,3m,6m,12m,inicio}.pdf, dist/relatorio-{1m,3m,6m,12m,inicio}.pdf
//   dist/relatorio.pdf = completo desde o início (link antigo).
// Usa os mesmos arquivos da página (painel.json, universalizacao.json, historico-diario.csv).
// Sem navegador: pdfmake (JavaScript puro), para rodar no build do Cloudflare.
// Uso: node scripts/gerar_relatorio.mjs [pasta de saída, padrão dist]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const PdfPrinter = require('pdfmake');
const SAIDA = pathToFileURL(`${resolve(process.argv[2] ?? new URL('../dist', import.meta.url).pathname)}/`);

const ler = (rel) => JSON.parse(readFileSync(new URL(`../public/dados/${rel}`, import.meta.url)));
const painel = ler('painel.json');
const d = ler('universalizacao.json');

const nf = (c = 0) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c });
const km = (m, c = 1) => `${nf(c).format(m / 1000)} km`;
const m = (v) => (v == null ? '–' : `${nf(0).format(v)} m`);
const n = (v) => (v == null ? '–' : nf(0).format(v));
const rs = (v) => (v == null ? '–' : v >= 1e6 ? `R$ ${nf(1).format(v / 1e6)} mi` : `R$ ${nf(0).format(v / 1e3)} mil`);
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MESES_L = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const mesL = (aaaamm) => MESES_L[Number(aaaamm.slice(5, 7)) - 1];
const dataBr = (iso) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });

// 2027 por bacia (mesma conta de src/bacias2027.ts)
const meses = d.ano2.meses;
const cron = d.ano2.cronograma;
const bacias27 = [...new Set(cron.map((c) => c.bacia))].map((b) => {
  const da = cron.filter((c) => c.bacia === b);
  const soma = (s) => da.filter((c) => c.servico === s).reduce((a, c) => a + (c.quantidade ?? 0), 0);
  const porMes = meses.map((mm) => da.filter((c) => c.servico === 'rede' && c.mes === mm).reduce((a, c) => a + (c.quantidade ?? 0), 0));
  const ativos = meses.filter((_, i) => porMes[i] > 0);
  return {
    bacia: b, rede: soma('rede'), lig: soma('ligacoes'), elev: soma('elevatorias'), rec: soma('recalque'),
    valor: da.reduce((a, c) => a + (c.valor ?? 0), 0), porMes, ativos,
    ruas: d.ano2.logradouros.filter((l) => l.bacia === b && !l.possivel_repeticao_de).length,
  };
}).filter((x) => x.rede > 0).sort((a, b) => b.rede - a.rede);
const teto = Math.max(...bacias27.flatMap((b) => b.porMes));
const tot27 = bacias27.reduce((a, b) => ({ rede: a.rede + b.rede, lig: a.lig + b.lig, elev: a.elev + b.elev, rec: a.rec + b.rec, valor: a.valor + b.valor, ruas: a.ruas + b.ruas }), { rede: 0, lig: 0, elev: 0, rec: 0, valor: 0, ruas: 0 });

const ex = painel.executado, prog = painel.previsto_programa;
const pct = Math.round((ex.rede_m / prog.rede_m) * 100);
const [anoFim, mesFim] = painel.fim_previsto.split('-');
const r1 = d.ano1.resumo.TOTAL;


// Evolução por período, a partir do histórico diário do painel (public/dados/historico-diario.csv,
// gravado por scripts/ler_painel.py). Cada período termina na data da atualização do painel.
const hist = readFileSync(new URL('../public/dados/historico-diario.csv', import.meta.url), 'utf8').trim().split('\n').slice(1)
  .map((l) => { const [data, bacia, acum, lig, rec, eee] = l.split(','); return { data, bacia, acum: +acum, lig: +lig, rec: +rec, eee: +eee }; });
const PERIODOS = [1, 3, 6, 12, 'inicio'];
const CONTRATO = 'Contrato de Concessão nº 09/97 (abastecimento de água e esgotamento sanitário): a concedente é a ION, Empresa de Infraestrutura e Obras de Niterói, que regula e fiscaliza a concessão. A divulgação destes dados é da Secretaria de Conservação e Serviços Públicos (SECONSER).';
const iso = (dt) => dt.toISOString().slice(0, 10);
const diaBr = (d) => d.split('-').reverse().join('/');
const fimDados = new Date(painel.atualizado_em).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const diasNoMes = (a, mm) => new Date(Date.UTC(a, mm, 0)).getUTCDate();
const acumAte = (bacia, d) => { let v = 0; for (const x of hist) if (x.bacia === bacia && x.data <= d) v = x.acum; return v; };
const somaEntre = (bacia, ini, fim, k) => hist.filter((x) => x.bacia === bacia && x.data >= ini && x.data <= fim).reduce((a, x) => a + x[k], 0);
// Cronograma só tem o acumulado previsto no fim de cada mês: dentro do mês, proporcional aos dias.
const prevAte = (d) => {
  const [a, mm, dd] = d.split('-').map(Number);
  const antes = mm === 1 ? `${a - 1}-12` : `${a}-${String(mm - 1).padStart(2, '0')}`;
  const p0 = painel.mensal.find((x) => x.mes === antes)?.previsto_m ?? 0;
  const p1 = painel.mensal.find((x) => x.mes === d.slice(0, 7))?.previsto_m ?? p0;
  return p0 + (p1 - p0) * (dd / diasNoMes(a, mm));
};
const diaAntes = (d) => { const t = new Date(`${d}T12:00:00Z`); t.setUTCDate(t.getUTCDate() - 1); return iso(t); };

function evolucao(nMeses) {
  // nMeses = 'inicio': desde o primeiro lançamento do painel (começo da universalização)
  const f = new Date(`${fimDados}T12:00:00Z`);
  const i = nMeses === 'inicio' ? new Date(`${hist[0].data}T12:00:00Z`) : new Date(f);
  if (nMeses !== 'inicio') { i.setUTCMonth(i.getUTCMonth() - nMeses); i.setUTCDate(i.getUTCDate() + 1); }
  const ini = iso(i), fim = fimDados, antes = diaAntes(ini);
  const conta = (bacia, de, ate) => ({
    rede: acumAte(bacia, ate) - acumAte(bacia, diaAntes(de)), lig: somaEntre(bacia, de, ate, 'lig'),
    rec: somaEntre(bacia, de, ate, 'rec'), eee: somaEntre(bacia, de, ate, 'eee'),
  });
  const tot = conta('Total', ini, fim);
  const previsto = prevAte(fim) - prevAte(antes);
  // meses do calendário dentro do período (o primeiro e o último podem ser parciais)
  const linhas = [];
  for (let c = new Date(Date.UTC(i.getUTCFullYear(), i.getUTCMonth(), 1)); iso(c) <= fim; c.setUTCMonth(c.getUTCMonth() + 1)) {
    const a = c.getUTCFullYear(), mm = c.getUTCMonth() + 1;
    const de = [iso(c), ini].sort().at(-1);
    const ate = [`${a}-${String(mm).padStart(2, '0')}-${diasNoMes(a, mm)}`, fim].sort()[0];
    const parcial = de.slice(8) !== '01' || Number(ate.slice(8)) !== diasNoMes(a, mm);
    linhas.push({ rot: `${MESES_L[mm - 1]} de ${a}${parcial ? ` (${Number(de.slice(8))} a ${Number(ate.slice(8))})` : ''}`, ...conta('Total', de, ate), prev: prevAte(ate) - prevAte(diaAntes(de)) });
  }
  const tetoMes = Math.max(...linhas.map((l) => Math.max(l.rede, l.prev)), 1);
  const bacias = painel.por_bacia.map((b) => ({ bacia: b.bacia, ...conta(b.bacia, ini, fim), acum: b.rede_m })).sort((a, b) => b.rede - a.rede);
  const nome = nMeses === 'inicio' ? 'Desde o início da universalização' : nMeses === 1 ? 'Último mês' : `Últimos ${nMeses} meses`;
  const rotulo = `${nome}: de ${diaBr(ini)} a ${diaBr(fim)}`;
  return { ini, fim, rotulo, tot, previsto, linhas, tetoMes, bacias };
}
const itens1 = [...d.ano1.itens].sort((a, b) => (a.bacia ?? '').localeCompare(b.bacia ?? '', 'pt-BR') || a.logradouro.localeCompare(b.logradouro, 'pt-BR'));
const ruas27 = d.ano2.logradouros.filter((l) => !l.possivel_repeticao_de).sort((a, b) => a.bacia.localeCompare(b.bacia, 'pt-BR') || a.logradouro.localeCompare(b.logradouro, 'pt-BR'));


// ---------------------------------------------------------------- desenho
const AZUL = '#143f78', AZUL2 = '#1e4f9c', TINTA = '#0f1e33', CINZA = '#4b5a70', LINHA = '#d3dbe6', FUNDO = '#eef2f8', AMARELO = '#ffd23f';
const fonte = (familia, peso) => new URL(`../node_modules/@fontsource/${familia}/files/${familia}-latin-${peso}-normal.woff`, import.meta.url).pathname;
const impressora = new PdfPrinter({
  PS: { normal: fonte('public-sans', 400), bold: fonte('public-sans', 700), italics: fonte('public-sans', 400), bolditalics: fonte('public-sans', 700) },
  AR: { normal: fonte('archivo-narrow', 600), bold: fonte('archivo-narrow', 700), italics: fonte('archivo-narrow', 600), bolditalics: fonte('archivo-narrow', 700) },
});
const brasao = `data:image/png;base64,${readFileSync(new URL('../public/brasao.png', import.meta.url)).toString('base64')}`;

const tabelaLayout = {
  hLineWidth: (i, no) => (i === 0 ? 0 : i === 1 ? 1.2 : i === no.table.body.length && no.temRodape ? 1.2 : 0.5),
  hLineColor: (i) => (i === 1 ? TINTA : LINHA),
  vLineWidth: () => 0,
  paddingLeft: () => 4, paddingRight: () => 4, paddingTop: () => 3, paddingBottom: () => 3,
};
const th = (t, dir) => (typeof t === 'object' ? { style: 'th', ...t } : { text: t, style: 'th', alignment: dir ? 'right' : 'left' });
const td = (t, dir) => ({ text: String(t ?? ''), alignment: dir ? 'right' : 'left' });
// colunas: [rótulo, numérica?, largura]; linhas: arrays de textos; rodape: array opcional
function tabela(colunas, linhas, rodape) {
  const body = [colunas.map(([t, nn]) => th(t, nn)), ...linhas.map((l) => l.map((v, k) => (typeof v === 'object' && v !== null ? v : td(v, colunas[k][1]))))];
  if (rodape) body.push(rodape.map((v, k) => ({ ...(typeof v === 'object' && v !== null ? v : td(v, colunas[k][1])), bold: true })));
  return { table: { headerRows: 1, dontBreakRows: true, widths: colunas.map((c) => c[2] ?? '*'), body }, layout: { ...tabelaLayout, hLineWidth: (i, no) => (i === 0 ? 0 : i === 1 || (rodape && i === no.table.body.length - 1) ? 1.2 : i === no.table.body.length ? 0 : 0.5), hLineColor: (i, no) => (i === 1 || (rodape && i === no.table.body.length - 1) ? TINTA : LINHA) }, fontSize: 8.4, margin: [0, 0, 0, 4] };
}
const h2 = (t, quebra) => [
  { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 1.6, lineColor: AZUL }], margin: [0, quebra ? 0 : 18, 0, 4], ...(quebra ? { pageBreak: 'before' } : {}) },
  { text: t, style: 'h2' },
];
const h3 = (t) => ({ text: t, style: 'h3' });
const nota = (t) => ({ text: t, style: 'nota' });
const numeros = (itens) => ({
  columns: itens.map(([v, r]) => ({
    table: { widths: ['*'], body: [[{ stack: [{ text: v, style: 'num' }, { text: r, fontSize: 7.5, color: CINZA }], fillColor: FUNDO }]] },
    layout: { hLineWidth: () => 0, vLineWidth: (i) => (i === 0 ? 2.5 : 0), vLineColor: () => AMARELO, paddingLeft: () => 7, paddingTop: () => 4, paddingBottom: () => 4 },
  })),
  columnGap: 8, margin: [0, 6, 0, 2],
});
const barras = (feito, prev, teto, w = 80) => ({
  canvas: [
    { type: 'rect', x: 0, y: 0, w: Math.max(0.5, (prev / teto) * w), h: 9, lineColor: AZUL, lineWidth: 0.7, dash: { length: 2, space: 1.5 } },
    { type: 'rect', x: 0, y: 2.2, w: (feito / teto) * w, h: 4.6, color: AZUL2 },
  ],
});
const legendaBarras = {
  columns: [
    { canvas: [{ type: 'rect', x: 0, y: 2, w: 8, h: 4.6, color: AZUL2 }], width: 10 }, { text: 'executado', width: 'auto' },
    { canvas: [{ type: 'rect', x: 0, y: 0.5, w: 8, h: 7, lineColor: AZUL, lineWidth: 0.7, dash: { length: 2, space: 1.5 } }], width: 10, margin: [5, 0, 0, 0] }, { text: 'previsto', width: 'auto', margin: [5, 0, 0, 0] },
  ], columnGap: 1, style: 'th', fontSize: 7,
};

function secaoEvolucao(e) {
  return [
    ...h2(e.rotulo),
    { text: [`No período foram instalados `, { text: km(e.tot.rede), bold: true }, ` de rede coletora e feitas ${n(e.tot.lig)} ligações de imóveis. O cronograma da concessionária previa ${km(e.previsto)} de rede no mesmo período${e.previsto > 0 ? ` (${Math.round((e.tot.rede / e.previsto) * 100)}% do previsto)` : ''}.`], style: 'frase' },
    numeros([[km(e.tot.rede), 'rede coletora'], [n(e.tot.lig), 'ligações de imóveis'], [km(e.tot.rec), 'linha de recalque'], [n(e.tot.eee), 'estações elevatórias']]),
    h3('Mês a mês'),
    tabela(
      [['Mês', false, '*'], ['Rede', true, 52], ['Rede prevista', true, 58], [legendaBarras, false, 86], ['Ligações', true, 42], ['Recalque', true, 44], ['Elevatórias', true, 46]],
      e.linhas.map((l) => [l.rot, m(l.rede), m(l.prev), barras(l.rede, l.prev, e.tetoMes), n(l.lig), m(l.rec), n(l.eee)]),
      e.linhas.length > 1 ? ['Período', m(e.tot.rede), m(e.previsto), '', n(e.tot.lig), m(e.tot.rec), n(e.tot.eee)] : null,
    ),
    h3('Por bacia no período'),
    tabela(
      [['Bacia', false, '*'], ['Rede no período', true, 70], ['Ligações', true, 50], ['Recalque', true, 55], ['Elevatórias', true, 55], ['Rede acumulada', true, 70]],
      e.bacias.map((b) => [b.bacia, m(b.rede), n(b.lig), m(b.rec), n(b.eee), m(b.acum)]),
    ),
    nota(`Histórico diário do painel da concessionária, desde ${diaBr(hist[0].data)}; dias sem lançamento contam zero. A rede prevista vem do cronograma mensal e, dentro de cada mês, é proporcional aos dias.`),
  ];
}

function secaoAndamento(acumulado) {
  const pb = painel.por_bacia;
  return [
    ...h2(`Andamento da obra${acumulado ? ' (acumulado)' : ''}`),
    { text: [{ text: km(ex.rede_m), bold: true }, ` de rede coletora instalados, ${pct}% dos ${km(prog.rede_m, 0)} previstos até ${MESES_L[Number(mesFim) - 1]} de ${anoFim}.`], style: 'frase' },
    numeros([[km(ex.rede_m), 'rede coletora'], [n(ex.ligacoes), 'ligações de imóveis'], [km(ex.recalque_m), 'linha de recalque'], [n(ex.elevatorias), 'estações elevatórias']]),
    h3('Executado por bacia (medido na obra)'),
    tabela([['Bacia'], ['Rede', true], ['Ligações', true], ['Recalque', true]],
      pb.map((b) => [b.bacia, m(b.rede_m), n(b.ligacoes), m(b.recalque_m)]),
      ['Total', m(pb.reduce((a, b) => a + b.rede_m, 0)), n(pb.reduce((a, b) => a + b.ligacoes, 0)), m(pb.reduce((a, b) => a + (b.recalque_m ?? 0), 0))]),
  ];
}

function secoesGerais() {
  const metade = Math.ceil(ruas27.length / 2);
  const colRuas = (lista) => tabela([['Bacia', false, 62], ['Logradouro']], lista.map((l) => [l.bacia, l.logradouro]));
  return [
    ...h2('Primeiro ano, região por região'),
    nota(`${d.ano1.periodo}. Total informado nas planilhas: ${m(r1.rede_m)} de rede, ${n(r1.ligacoes)} ligações, ${n(r1.elevatorias)} elevatórias e ${m(r1.recalque_m)} de recalque.`),
    tabela([['Região'], ['Bacia', false, 70], ['Situação', false, 70], ['Rede', true, 55], ['Ligações', true, 45], ['Elevatórias', true, 48]],
      d.ano1.regioes.map((r) => [r.nome, r.bacia, r.situacao, m(r.rede_m), n(r.ligacoes), n(r.elevatorias)])),

    ...h2('O que vem em 2027', true),
    { text: ['A concessionária prevê ', { text: km(tot27.rede), bold: true }, ` de rede coletora e ${n(tot27.lig)} ligações em 2027, em ${bacias27.length} bacias.`], style: 'frase' },
    h3('Por bacia'),
    tabela([['Bacia', false, 62], ['Meses de obra'], ['Rede', true, 50], ['Ligações', true, 40], ['Elevatórias', true, 44], ['Recalque', true, 46], ['Ruas', true, 28], ['Valor estimado', true, 58]],
      bacias27.map((b) => [b.bacia, `de ${mesL(b.ativos[0])} a ${mesL(b.ativos.at(-1))}`, m(b.rede), n(b.lig), n(b.elev), m(b.rec), n(b.ruas), rs(b.valor)]),
      ['Total', '', m(tot27.rede), n(tot27.lig), n(tot27.elev), m(tot27.rec), n(tot27.ruas), rs(tot27.valor)]),
    h3('Calendário de 2027 (rede coletora por mês; mais escuro, mais rede)'),
    tabela([['Bacia', false, 70], [{ columns: MESES.map((x) => ({ text: x, alignment: 'center', width: 25 })), columnGap: 0, fontSize: 7 }, false, 300], ['Rede', true, '*']],
      bacias27.map((b) => [b.bacia, { canvas: b.porMes.map((v, k) => ({ type: 'rect', x: k * 25, y: 1, w: 24, h: 8, color: v > 0 ? AZUL2 : '#e6edf8', fillOpacity: v > 0 ? 0.3 + 0.7 * (v / teto) : 1 })) }, km(b.rede)])),
    nota(`Valor estimado: quantidade vezes preço unitário fixo, informado pela concessionária; não é custo apurado. ${d.observacoes.join(' ')}`),

    ...h2('Ruas do primeiro ano', true),
    tabela([['Bacia', false, 62], ['Bairro', false, 90], ['Logradouro'], ['Rede', true, 50], ['Ligações', true, 42]],
      itens1.map((i) => [i.bacia ?? '', i.bairro ?? i.bairro_informado ?? '', i.logradouro, m(i.rede_m), n(i.ligacoes)])),

    ...h2('Ruas previstas para 2027', true),
    { columns: [colRuas(ruas27.slice(0, metade)), colRuas(ruas27.slice(metade))], columnGap: 14 },
    nota('Lista da concessionária, sem grafias repetidas. A divisão por tipo de logradouro (comunidade, particular ou público) ainda não foi enviada.'),
  ];
}

function documento(e, completo, rodapeExtra) {
  return {
    pageSize: 'A4', pageMargins: [40, 44, 40, 48],
    info: { title: `Universalização do saneamento em Niterói: ${completo ? 'relatório completo' : 'evolução'}, ${rodapeExtra}`, author: 'Prefeitura de Niterói (SECONSER)' },
    defaultStyle: { font: 'PS', fontSize: 9.2, lineHeight: 1.2, color: TINTA },
    styles: {
      h1: { font: 'AR', bold: true, fontSize: 25, color: '#ffffff', lineHeight: 1 },
      h2: { font: 'AR', bold: true, fontSize: 15, color: AZUL, margin: [0, 0, 0, 6] },
      h3: { font: 'AR', bold: true, fontSize: 11, color: AZUL, margin: [0, 10, 0, 5] },
      frase: { fontSize: 10.5, margin: [0, 2, 0, 2] },
      num: { font: 'AR', bold: true, fontSize: 15, color: AZUL },
      th: { bold: true, color: CINZA, fontSize: 8 },
      nota: { fontSize: 8, color: CINZA, margin: [0, 4, 0, 0] },
    },
    footer: (atual, total) => ({
      columns: [{ text: `Universalização do saneamento em Niterói · ${completo ? 'relatório completo' : 'evolução'}, ${rodapeExtra} · dados de ${dataBr(painel.atualizado_em)}` }, { text: `página ${atual} de ${total}`, alignment: 'right', width: 80 }],
      fontSize: 7, color: CINZA, margin: [40, 16, 40, 0],
    }),
    content: [
      {
        table: { widths: ['*'], body: [[{
          columns: [{ image: brasao, width: 34 }, { stack: [{ text: 'Universalização do saneamento em Niterói', style: 'h1' }, { text: 'Prefeitura de Niterói · Secretaria de Conservação e Serviços Públicos', color: '#c6d2e6', margin: [0, 5, 0, 0] }] }],
          columnGap: 14, fillColor: AZUL,
        }]] },
        layout: { hLineWidth: () => 0, vLineWidth: () => 0, paddingLeft: () => 20, paddingRight: () => 20, paddingTop: () => 18, paddingBottom: () => 18 },
      },
      nota(`Dados enviados oficialmente pela Águas de Niterói (concessionária) à Prefeitura. Painel da concessionária atualizado em ${dataBr(painel.atualizado_em)}; planilhas de ${d.relatorio.gerado_em.split('-').reverse().join('/')}. Site: saneamento-niteroi.labdados.org`),
      ...secaoEvolucao(e),
      ...secaoAndamento(true),
      ...(completo ? secoesGerais() : []),
      { text: CONTRATO, fontSize: 7.5, color: CINZA, margin: [0, 22, 0, 0] },
    ],
  };
}

const gerar = (def) => new Promise((ok, erro) => {
  const doc = impressora.createPdfKitDocument(def);
  const partes = [];
  doc.on('data', (c) => partes.push(c));
  doc.on('end', () => ok(Buffer.concat(partes)));
  doc.on('error', erro);
  doc.end();
});

mkdirSync(SAIDA, { recursive: true });
const sufixo = (p) => (p === 'inicio' ? 'inicio' : `${p}m`);
for (const p of PERIODOS) {
  const e = evolucao(p);
  const nomeP = p === 'inicio' ? 'desde o início' : p === 1 ? 'último mês' : `últimos ${p} meses`;
  for (const completo of [true, false]) {
    const buf = await gerar(documento(e, completo, nomeP));
    const arqs = completo ? [`relatorio-completo-${sufixo(p)}.pdf`, ...(p === 'inicio' ? ['relatorio.pdf'] : [])] : [`relatorio-${sufixo(p)}.pdf`];
    for (const a of arqs) writeFileSync(new URL(a, SAIDA), buf);
  }
}
console.log(`Relatórios em PDF gerados em ${SAIDA.pathname}`);
