// Gera public/relatorio.pdf: os números do site num documento para baixar, imprimir ou anexar.
// Usa os mesmos arquivos da página (painel.json e universalizacao.json), então sai sempre igual ao site.
// Uso: npm run relatorio   (roda também na rotina diária do painel)
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';

const ler = (rel) => JSON.parse(readFileSync(new URL(`../public/dados/${rel}`, import.meta.url)));
const painel = ler('painel.json');
const d = ler('universalizacao.json');

const nf = (c = 0) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c });
const km = (m, c = 1) => `${nf(c).format(m / 1000)} km`;
const m = (v) => (v == null ? '–' : `${nf(0).format(v)} m`);
const n = (v) => (v == null ? '–' : nf(0).format(v));
const rs = (v) => (v == null ? '–' : v >= 1e6 ? `R$ ${nf(1).format(v / 1e6)} mi` : `R$ ${nf(0).format(v / 1e3)} mil`);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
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

const b64 = (rel) => readFileSync(new URL(`../node_modules/@fontsource-variable/${rel}`, import.meta.url)).toString('base64');
const ps = b64('public-sans/files/public-sans-latin-wght-normal.woff2');
const ar = b64('archivo/files/archivo-latin-wdth-normal.woff2');
const brasao = readFileSync(new URL('../public/brasao.png', import.meta.url)).toString('base64');

const itens1 = [...d.ano1.itens].sort((a, b) => (a.bacia ?? '').localeCompare(b.bacia ?? '', 'pt-BR') || a.logradouro.localeCompare(b.logradouro, 'pt-BR'));
const ruas27 = d.ano2.logradouros.filter((l) => !l.possivel_repeticao_de).sort((a, b) => a.bacia.localeCompare(b.bacia, 'pt-BR') || a.logradouro.localeCompare(b.logradouro, 'pt-BR'));

const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Universalização do saneamento em Niterói: relatório</title><style>
@font-face { font-family: 'PS'; src: url(data:font/woff2;base64,${ps}) format('woff2'); font-weight: 100 900; }
@font-face { font-family: 'AR'; src: url(data:font/woff2;base64,${ar}) format('woff2'); font-stretch: 62% 125%; font-weight: 100 900; }
@page { size: A4; margin: 16mm 14mm 18mm; }
* { box-sizing: border-box; }
body { margin: 0; font: 9.5pt/1.45 'PS', sans-serif; color: #0f1e33; }
h1, h2, h3 { font-family: 'AR', sans-serif; font-stretch: 80%; color: #143f78; margin: 0; line-height: 1.05; }
h1 { font-size: 26pt; font-weight: 800; }
h2 { font-size: 15pt; font-weight: 780; margin: 0 0 3mm; padding-top: 2mm; border-top: 2px solid #143f78; }
h3 { font-size: 11pt; font-weight: 700; margin: 4mm 0 2mm; }
section { margin-top: 8mm; }
.capa { display: flex; gap: 5mm; align-items: center; padding: 7mm 8mm; background: #143f78; color: #fff; }
.capa h1 { color: #fff; }
.capa p { margin: 1.5mm 0 0; color: #c6d2e6; }
.capa img { width: 13mm; }
.fonte { margin: 3mm 0 0; color: #4b5a70; font-size: 8.5pt; }
.numeros { display: grid; grid-template-columns: repeat(4, 1fr); gap: 3mm; margin-top: 3mm; }
.numeros div { border-left: 3px solid #ffd23f; padding: 1mm 3mm; background: #eef2f8; }
.numeros strong { display: block; font-family: 'AR'; font-stretch: 80%; font-size: 16pt; color: #143f78; }
.numeros span { font-size: 8pt; color: #4b5a70; }
p.frase { font-size: 11pt; margin: 3mm 0 0; }
table { width: 100%; border-collapse: collapse; font-size: 8.6pt; font-variant-numeric: tabular-nums; }
th { text-align: left; font-weight: 650; color: #4b5a70; border-bottom: 1.5px solid #0f1e33; padding: 1.2mm 1.5mm; }
td { border-bottom: 0.5px solid #d3dbe6; padding: 1mm 1.5mm; }
tfoot td { font-weight: 700; border-top: 1.5px solid #0f1e33; border-bottom: 0; }
.n { text-align: right; }
thead { display: table-header-group; }
tr { break-inside: avoid; }
.faixa { display: grid; grid-template-columns: repeat(12, 1fr); gap: 1px; min-width: 60mm; }
.faixa span { height: 3.2mm; background: #e6edf8; }
.faixa--rot span { height: auto; background: none; font-size: 7pt; text-align: center; color: #4b5a70; }
.nota { color: #4b5a70; font-size: 8.5pt; margin: 2mm 0 0; }
.quebra { break-before: page; }
.colunas { columns: 2; column-gap: 8mm; }
.colunas table { break-inside: auto; }
</style></head><body>
<header class="capa"><img src="data:image/png;base64,${brasao}" alt=""><div>
  <h1>Universalização do saneamento em Niterói</h1>
  <p>Prefeitura de Niterói · Secretaria de Conservação e Serviços Públicos</p>
</div></header>
<p class="fonte">Dados enviados oficialmente pela Águas de Niterói (concessionária) à Prefeitura. Painel da concessionária atualizado em ${dataBr(painel.atualizado_em)}; planilhas de ${d.relatorio.gerado_em.split('-').reverse().join('/')}. Site: esgoto-niteroi.labdados.org</p>

<section>
  <h2>Andamento da obra</h2>
  <p class="frase"><strong>${km(ex.rede_m)}</strong> de rede coletora instalados, ${pct}% dos ${km(prog.rede_m, 0)} previstos até ${MESES_L[Number(mesFim) - 1]} de ${anoFim}.</p>
  <div class="numeros">
    <div><strong>${km(ex.rede_m)}</strong><span>rede coletora</span></div>
    <div><strong>${n(ex.ligacoes)}</strong><span>ligações de imóveis</span></div>
    <div><strong>${km(ex.recalque_m)}</strong><span>linha de recalque</span></div>
    <div><strong>${n(ex.elevatorias)}</strong><span>estações elevatórias</span></div>
  </div>
  <h3>Executado por bacia (medido na obra)</h3>
  <table><thead><tr><th>Bacia</th><th class="n">Rede</th><th class="n">Ligações</th><th class="n">Recalque</th></tr></thead>
  <tbody>${painel.por_bacia.map((b) => `<tr><td>${esc(b.bacia)}</td><td class="n">${m(b.rede_m)}</td><td class="n">${n(b.ligacoes)}</td><td class="n">${m(b.recalque_m)}</td></tr>`).join('')}</tbody>
  <tfoot><tr><td>Total</td><td class="n">${m(painel.por_bacia.reduce((a, b) => a + b.rede_m, 0))}</td><td class="n">${n(painel.por_bacia.reduce((a, b) => a + b.ligacoes, 0))}</td><td class="n">${m(painel.por_bacia.reduce((a, b) => a + b.recalque_m, 0))}</td></tr></tfoot></table>
</section>

<section>
  <h2>Primeiro ano, região por região</h2>
  <p class="nota">${esc(d.ano1.periodo)}. Total informado nas planilhas: ${m(r1.rede_m)} de rede, ${n(r1.ligacoes)} ligações, ${n(r1.elevatorias)} elevatórias e ${m(r1.recalque_m)} de recalque.</p>
  <table><thead><tr><th>Região</th><th>Bacia</th><th>Situação</th><th class="n">Rede</th><th class="n">Ligações</th><th class="n">Elevatórias</th></tr></thead>
  <tbody>${d.ano1.regioes.map((r) => `<tr><td>${esc(r.nome)}</td><td>${esc(r.bacia)}</td><td>${esc(r.situacao)}</td><td class="n">${m(r.rede_m)}</td><td class="n">${n(r.ligacoes)}</td><td class="n">${n(r.elevatorias)}</td></tr>`).join('')}</tbody></table>
</section>

<section class="quebra">
  <h2>O que vem em 2027</h2>
  <p class="frase">A concessionária prevê <strong>${km(tot27.rede)}</strong> de rede coletora e ${n(tot27.lig)} ligações em 2027, em ${bacias27.length} bacias.</p>
  <h3>Por bacia</h3>
  <table><thead><tr><th>Bacia</th><th>Meses de obra</th><th class="n">Rede</th><th class="n">Ligações</th><th class="n">Elevatórias</th><th class="n">Recalque</th><th class="n">Ruas</th><th class="n">Valor estimado</th></tr></thead>
  <tbody>${bacias27.map((b) => `<tr><td>${esc(b.bacia)}</td><td>de ${mesL(b.ativos[0])} a ${mesL(b.ativos.at(-1))}</td><td class="n">${m(b.rede)}</td><td class="n">${n(b.lig)}</td><td class="n">${n(b.elev)}</td><td class="n">${m(b.rec)}</td><td class="n">${n(b.ruas)}</td><td class="n">${rs(b.valor)}</td></tr>`).join('')}</tbody>
  <tfoot><tr><td>Total</td><td></td><td class="n">${m(tot27.rede)}</td><td class="n">${n(tot27.lig)}</td><td class="n">${n(tot27.elev)}</td><td class="n">${m(tot27.rec)}</td><td class="n">${n(tot27.ruas)}</td><td class="n">${rs(tot27.valor)}</td></tr></tfoot></table>
  <h3>Calendário de 2027 (rede coletora por mês; mais escuro, mais rede)</h3>
  <table><thead><tr><th>Bacia</th><th><div class="faixa faixa--rot">${MESES.map((x) => `<span>${x}</span>`).join('')}</div></th><th class="n">Rede</th></tr></thead>
  <tbody>${bacias27.map((b) => `<tr><td>${esc(b.bacia)}</td><td><div class="faixa">${b.porMes.map((v) => `<span style="background:${v > 0 ? `rgb(30 79 156 / ${(0.3 + 0.7 * (v / teto)).toFixed(2)})` : '#e6edf8'}"></span>`).join('')}</div></td><td class="n">${km(b.rede)}</td></tr>`).join('')}</tbody></table>
  <p class="nota">Valor estimado: quantidade vezes preço unitário fixo, informado pela concessionária; não é custo apurado. ${d.observacoes.map(esc).join(' ')}</p>
</section>

<section class="quebra">
  <h2>Ruas do primeiro ano</h2>
  <table><thead><tr><th>Bacia</th><th>Bairro</th><th>Logradouro</th><th class="n">Rede</th><th class="n">Ligações</th></tr></thead>
  <tbody>${itens1.map((i) => `<tr><td>${esc(i.bacia ?? '')}</td><td>${esc(i.bairro ?? i.bairro_informado ?? '')}</td><td>${esc(i.logradouro)}</td><td class="n">${m(i.rede_m)}</td><td class="n">${n(i.ligacoes)}</td></tr>`).join('')}</tbody></table>
</section>

<section class="quebra">
  <h2>Ruas previstas para 2027</h2>
  <div class="colunas"><table><thead><tr><th>Bacia</th><th>Logradouro</th></tr></thead>
  <tbody>${ruas27.map((l) => `<tr><td>${esc(l.bacia)}</td><td>${esc(l.logradouro)}</td></tr>`).join('')}</tbody></table></div>
  <p class="nota">Lista da concessionária, sem grafias repetidas. A divisão por tipo de logradouro (comunidade, particular ou público) ainda não foi enviada.</p>
</section>
</body></html>`;

const navegador = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const pagina = await navegador.newPage();
await pagina.setContent(html, { waitUntil: 'load' });
await pagina.pdf({
  path: new URL('../public/relatorio.pdf', import.meta.url).pathname, format: 'A4', printBackground: true, preferCSSPageSize: true,
  displayHeaderFooter: true, headerTemplate: '<span></span>',
  footerTemplate: `<div style="font:7pt sans-serif;color:#4b5a70;width:100%;padding:0 14mm;display:flex;justify-content:space-between"><span>Universalização do saneamento em Niterói · dados de ${dataBr(painel.atualizado_em)}</span><span>página <span class="pageNumber"></span> de <span class="totalPages"></span></span></div>`,
});
await navegador.close();
console.log('public/relatorio.pdf gerado');
