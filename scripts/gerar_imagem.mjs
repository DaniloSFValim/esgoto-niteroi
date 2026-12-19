// Gera public/og.png (1200x630), a imagem que aparece ao compartilhar o link (WhatsApp, redes).
// Uso: npm run imagem   (depois de npm run dados)
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';

const d = JSON.parse(readFileSync(new URL('../public/dados/universalizacao.json', import.meta.url)));
const fmt = (v, c = 1) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c }).format(v);
const feito = d.ano1.resumo.TOTAL.rede_m;
const previsto = d.ano2.cronograma.filter((c) => c.servico === 'rede').reduce((a, c) => a + c.quantidade, 0);
const pf = (feito / (feito + previsto)) * 100;
const b64 = (rel) => readFileSync(new URL(`../node_modules/@fontsource-variable/${rel}`, import.meta.url)).toString('base64');
const ps = b64('public-sans/files/public-sans-latin-wght-normal.woff2');
const ar = b64('archivo/files/archivo-latin-wdth-normal.woff2');
const brasao = readFileSync(new URL('../public/brasao.png', import.meta.url)).toString('base64');
const pvs = [];
for (let k = 0; k * 1000 <= feito + previsto; k += 10) {
  const f = k * 1000 <= feito;
  pvs.push(`<i style="left:${(k * 1000 / (feito + previsto)) * 100}%;${f ? 'background:#008f84;border-color:#008f84' : ''}"></i>`);
}

// mesma identidade do site: papel milimetrado, um só tom, previsto tracejado
const html = `<!doctype html><html><head><style>
@font-face { font-family: PS; src: url(data:font/woff2;base64,${ps}) format('woff2'); font-weight: 100 900; }
@font-face { font-family: AR; src: url(data:font/woff2;base64,${ar}) format('woff2'); font-weight: 100 900; font-stretch: 62% 125%; }
body { margin: 0; width: 1200px; height: 630px; font-family: PS; color: #142826; box-sizing: border-box; padding: 52px 72px 60px;
  display: flex; flex-direction: column; border-bottom: 10px solid #0d3b3a; background-color: #fff;
  background-image: linear-gradient(rgb(13 59 58/.085) 1px, transparent 1px), linear-gradient(90deg, rgb(13 59 58/.085) 1px, transparent 1px),
    linear-gradient(rgb(13 59 58/.045) 1px, transparent 1px), linear-gradient(90deg, rgb(13 59 58/.045) 1px, transparent 1px);
  background-size: 40px 40px, 40px 40px, 8px 8px, 8px 8px; }
.org { display: flex; align-items: center; gap: 16px; font-size: 24px; }
.org img { width: 44px; } .org b { font-family: AR; font-stretch: 85%; display: block; font-size: 27px; } .org span { color: #4a5d5b; font-size: 20px; }
h1 { font-family: AR; font-stretch: 78%; font-size: 104px; line-height: .95; font-weight: 800; color: #0d3b3a; margin: 36px 0 0; }
.nums { display: flex; margin-top: auto; font-size: 24px; color: #4a5d5b; }
.nums div { display: flex; flex-direction: column; }
.nums strong { font-family: AR; font-stretch: 78%; font-size: 72px; line-height: 1; font-weight: 800; color: #0d3b3a; }
.nums div:first-child { width: ${pf}%; flex: none; }
.linha { position: relative; height: 26px; display: flex; align-items: center; margin-top: 22px; }
.f { width: ${pf}%; height: 8px; background: #008f84; }
.p { flex: 1; height: 8px; background: repeating-linear-gradient(90deg, #008f84 0 18px, transparent 18px 28px); }
i { position: absolute; top: 50%; width: 18px; height: 18px; margin: -9px 0 0 -9px; border-radius: 50%; background: #fff; border: 3px solid #008f84; box-sizing: border-box; }
</style></head><body>
<div class="org"><img src="data:image/png;base64,${brasao}"><div><b>Prefeitura de Niterói</b><span>Secretaria de Conservação e Serviços Públicos</span></div></div>
<h1>Rede de esgoto<br>em Niterói</h1>
<div class="nums"><div><strong>${fmt(feito / 1000)} km</strong>instalados no primeiro ano</div><div style="padding-left:24px"><strong>+${fmt(previsto / 1000)} km</strong>previstos para 2027</div></div>
<div class="linha"><span class="f"></span><span class="p"></span>${pvs.join('')}</div>
</body></html>`;

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.setContent(html);
await p.evaluate(() => document.fonts.ready);
await p.screenshot({ path: new URL('../public/og.png', import.meta.url).pathname });
await b.close();
console.log('public/og.png gerada');
