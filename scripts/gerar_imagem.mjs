// Gera public/og.png (1200x630), a imagem que aparece ao compartilhar o link (WhatsApp, redes).
// Uso: npm run imagem   (depois de npm run dados)
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';

const d = JSON.parse(readFileSync(new URL('../public/dados/universalizacao.json', import.meta.url)));
const fmt = (v, c = 1) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c }).format(v);
const feito = d.ano1.resumo.TOTAL.rede_m;
const previsto = d.ano2.cronograma.filter((c) => c.servico === 'rede').reduce((a, c) => a + c.quantidade, 0);
const pf = (feito / (feito + previsto)) * 100;
const fonte = readFileSync(new URL('../node_modules/@fontsource-variable/public-sans/files/public-sans-latin-wght-normal.woff2', import.meta.url)).toString('base64');

const html = `<!doctype html><html><head><style>
@font-face { font-family: PS; src: url(data:font/woff2;base64,${fonte}) format('woff2'); font-weight: 100 900; }
body { margin: 0; width: 1200px; height: 630px; font-family: PS; background: #0d3b3a; color: #fff; box-sizing: border-box; padding: 64px 72px; display: flex; flex-direction: column; }
.org { font-size: 26px; opacity: .85; }
h1 { font-size: 76px; line-height: 1.02; letter-spacing: -.025em; font-weight: 820; margin: 28px 0 0; max-width: 16ch; }
.nums { display: flex; margin-top: auto; font-size: 26px; }
.nums div { display: flex; flex-direction: column; }
.nums strong { font-size: 52px; font-weight: 800; letter-spacing: -.02em; }
.nums div:first-child { width: ${pf}%; flex: none; }
.barra { display: flex; gap: 4px; height: 38px; margin-top: 18px; }
.f { width: ${pf}%; background: #2fc4b6; border-radius: 6px; }
.p { flex: 1; border-radius: 6px; background: repeating-linear-gradient(135deg, #f3a76b 0 5px, #0d3b3a 5px 14px); border: 2px solid #f3a76b; }
</style></head><body>
<div class="org">Prefeitura de Niterói · Universalização do esgoto</div>
<h1>Esgoto coletado em mais ruas de Niterói</h1>
<div class="nums"><div><strong>${fmt(feito / 1000)} km</strong>instalados no 1º ano</div><div style="padding-left:24px"><strong>+ ${fmt(previsto / 1000)} km</strong>previstos para 2027</div></div>
<div class="barra"><span class="f"></span><span class="p"></span></div>
</body></html>`;

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.setContent(html);
await p.evaluate(() => document.fonts.ready);
await p.screenshot({ path: new URL('../public/og.png', import.meta.url).pathname });
await b.close();
console.log('public/og.png gerada');
