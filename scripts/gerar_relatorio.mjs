// Gera public/relatorio.pdf (completo) e public/relatorio-{1,3,6,12}m.pdf (evolução no período):
// os números do site num documento para baixar, imprimir ou anexar.
// Usa os mesmos arquivos da página (painel.json e universalizacao.json), então sai sempre igual ao site.
// Uso: npm run relatorio   (roda também na rotina diária do painel)
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';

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
  return { ini, fim, rotulo, html: `
<section>
  <h2>${esc(rotulo)}</h2>
  <p class="frase">No período foram instalados <strong>${km(tot.rede)}</strong> de rede coletora e feitas ${n(tot.lig)} ligações de imóveis. O cronograma da concessionária previa ${km(previsto)} de rede no mesmo período${previsto > 0 ? ` (${Math.round((tot.rede / previsto) * 100)}% do previsto)` : ''}.</p>
  <div class="numeros">
    <div><strong>${km(tot.rede)}</strong><span>rede coletora</span></div>
    <div><strong>${n(tot.lig)}</strong><span>ligações de imóveis</span></div>
    <div><strong>${km(tot.rec)}</strong><span>linha de recalque</span></div>
    <div><strong>${n(tot.eee)}</strong><span>estações elevatórias</span></div>
  </div>
  <h3>Mês a mês</h3>
  <table><thead><tr><th>Mês</th><th class="n">Rede</th><th class="n">Rede prevista</th><th class="barra-cab"><span class="leg leg--feito"></span>executado <span class="leg leg--prev"></span>previsto</th><th class="n">Ligações</th><th class="n">Recalque</th><th class="n">Elevatórias</th></tr></thead>
  <tbody>${linhas.map((l) => `<tr><td>${esc(l.rot)}</td><td class="n">${m(l.rede)}</td><td class="n">${m(l.prev)}</td><td><div class="barras"><span class="b-prev" style="width:${((l.prev / tetoMes) * 100).toFixed(1)}%"></span><span class="b-feito" style="width:${((l.rede / tetoMes) * 100).toFixed(1)}%"></span></div></td><td class="n">${n(l.lig)}</td><td class="n">${m(l.rec)}</td><td class="n">${n(l.eee)}</td></tr>`).join('')}</tbody>
  ${linhas.length > 1 ? `<tfoot><tr><td>Período</td><td class="n">${m(tot.rede)}</td><td class="n">${m(previsto)}</td><td></td><td class="n">${n(tot.lig)}</td><td class="n">${m(tot.rec)}</td><td class="n">${n(tot.eee)}</td></tr></tfoot>` : ''}</table>
  <h3>Por bacia no período</h3>
  <table><thead><tr><th>Bacia</th><th class="n">Rede no período</th><th class="n">Ligações</th><th class="n">Recalque</th><th class="n">Elevatórias</th><th class="n">Rede acumulada</th></tr></thead>
  <tbody>${bacias.map((b) => `<tr><td>${esc(b.bacia)}</td><td class="n">${m(b.rede)}</td><td class="n">${n(b.lig)}</td><td class="n">${m(b.rec)}</td><td class="n">${n(b.eee)}</td><td class="n">${m(b.acum)}</td></tr>`).join('')}</tbody></table>
  <p class="nota">Histórico diário do painel da concessionária, desde ${diaBr(hist[0].data)}; dias sem lançamento contam zero. A rede prevista vem do cronograma mensal e, dentro de cada mês, é proporcional aos dias.</p>
</section>` };
}

const b64 = (rel) => readFileSync(new URL(`../node_modules/@fontsource-variable/${rel}`, import.meta.url)).toString('base64');
const ps = b64('public-sans/files/public-sans-latin-wght-normal.woff2');
const ar = b64('archivo/files/archivo-latin-wdth-normal.woff2');
const brasao = readFileSync(new URL('../public/brasao.png', import.meta.url)).toString('base64');

const itens1 = [...d.ano1.itens].sort((a, b) => (a.bacia ?? '').localeCompare(b.bacia ?? '', 'pt-BR') || a.logradouro.localeCompare(b.logradouro, 'pt-BR'));
const ruas27 = d.ano2.logradouros.filter((l) => !l.possivel_repeticao_de).sort((a, b) => a.bacia.localeCompare(b.bacia, 'pt-BR') || a.logradouro.localeCompare(b.logradouro, 'pt-BR'));

const documento = (periodo, completo) => `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Universalização do saneamento em Niterói: relatório</title><style>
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
.barras { position: relative; height: 3.4mm; min-width: 34mm; }
.barras span { position: absolute; left: 0; display: block; }
.b-prev { top: 0; height: 3.4mm; border: 1px dashed #143f78; }
.b-feito { top: 0.8mm; height: 1.8mm; background: #1e4f9c; }
.barra-cab { font-weight: 500; font-size: 7.5pt; white-space: nowrap; }
.leg { display: inline-block; width: 4mm; height: 2mm; margin: 0 1mm 0 2mm; vertical-align: middle; }
.leg--feito { background: #1e4f9c; } .leg--prev { border: 1px dashed #143f78; height: 2.6mm; }
.contrato { margin-top: 8mm; padding-top: 2mm; border-top: 0.5px solid #d3dbe6; color: #4b5a70; font-size: 8pt; }
</style></head><body>
<header class="capa"><img src="data:image/png;base64,${brasao}" alt=""><div>
  <h1>Universalização do saneamento em Niterói</h1>
  <p>Prefeitura de Niterói · Secretaria de Conservação e Serviços Públicos</p>
</div></header>
<p class="fonte">Dados enviados oficialmente pela Águas de Niterói (concessionária) à Prefeitura. Painel da concessionária atualizado em ${dataBr(painel.atualizado_em)}; planilhas de ${d.relatorio.gerado_em.split('-').reverse().join('/')}. Site: esgoto-niteroi.labdados.org</p>

${periodo ? periodo.html : ''}
<section${periodo ? ' class="quebra"' : ''}>
  <h2>Andamento da obra${periodo ? ' (acumulado)' : ''}</h2>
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

${!completo ? '' : `<section>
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
</section>`}
<p class="contrato">${CONTRATO}</p>
</body></html>`;

const navegador = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const pagina = await navegador.newPage();
const rodape = (extra) => `<div style="font:7pt sans-serif;color:#4b5a70;width:100%;padding:0 14mm;display:flex;justify-content:space-between"><span>Universalização do saneamento em Niterói${extra} · dados de ${dataBr(painel.atualizado_em)}</span><span>página <span class="pageNumber"></span> de <span class="totalPages"></span></span></div>`;
// Dois tipos (completo = evolução do período + todas as informações; evolucao = só o período) × cinco períodos.
// relatorio.pdf (link antigo) = completo desde o início.
const sufixo = (p) => (p === 'inicio' ? 'inicio' : `${p}m`);
const saidas = PERIODOS.flatMap((p) => {
  const periodo = evolucao(p);
  return [
    { arq: [`relatorio-completo-${sufixo(p)}.pdf`, ...(p === 'inicio' ? ['relatorio.pdf'] : [])], periodo, completo: true, n: p },
    { arq: [`relatorio-${sufixo(p)}.pdf`], periodo, completo: false, n: p },
  ];
});
for (const { arq, periodo, completo, n: p } of saidas) {
  await pagina.setContent(documento(periodo, completo), { waitUntil: 'load' });
  const nomeP = p === 'inicio' ? 'desde o início' : p === 1 ? 'último mês' : `últimos ${p} meses`;
  const buf = await pagina.pdf({
    format: 'A4', printBackground: true, preferCSSPageSize: true,
    displayHeaderFooter: true, headerTemplate: '<span></span>',
    footerTemplate: rodape(` · ${completo ? 'relatório completo' : 'evolução'}, ${nomeP}`),
  });
  for (const a of arq) writeFileSync(new URL(`../public/${a}`, import.meta.url), buf);
  console.log(`${arq.join(', ')} gerado`);
}
await navegador.close();
