// Gera public/og.png (1200x630), a imagem que aparece ao compartilhar o link (WhatsApp, redes).
// Usa os números do painel da concessionária (painel.json) e desenha o traçado da obra (obra.geojson)
// na mesma identidade "planta azul" da abertura do site.
// Uso: npm run imagem   (roda também na rotina diária do painel)
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';

const ler = (rel) => JSON.parse(readFileSync(new URL(`../public/dados/${rel}`, import.meta.url)));
const painel = ler('painel.json');
const obra = ler('obra.geojson');
const bairros = ler('bairros.geojson');
const fmt = (v, c = 1) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c }).format(v);
const feito = painel.executado.rede_m / 1000;
const total = painel.previsto_programa.rede_m / 1000;
const pf = Math.min(100, (feito / total) * 100);
const [anoFim, mesFim] = painel.fim_previsto.split('-');
const meses = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const atualizado = new Date(painel.atualizado_em).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });

const b64 = (rel) => readFileSync(new URL(`../node_modules/@fontsource-variable/${rel}`, import.meta.url)).toString('base64');
const ps = b64('public-sans/files/public-sans-latin-wght-normal.woff2');
const ar = b64('archivo/files/archivo-latin-wdth-normal.woff2');
const brasao = readFileSync(new URL('../public/brasao.png', import.meta.url)).toString('base64');

// mapa: projeção equirretangular simples, enquadrada nos bairros
const W = 600, H = 630;
const pts = [];
const anel = (g) => (g.type === 'Polygon' ? g.coordinates : g.type === 'MultiPolygon' ? g.coordinates.flat() : []);
for (const f of bairros.features) for (const r of anel(f.geometry)) pts.push(...r);
const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
const kx = Math.cos((((y0 + y1) / 2) * Math.PI) / 180);
const esc = Math.min((W - 20) / ((x1 - x0) * kx), (H - 20) / (y1 - y0));
const px = ([x, y]) => `${(10 + (x - x0) * kx * esc).toFixed(1)},${(H - 10 - (y - y0) * esc).toFixed(1)}`;
const caminho = (linhas) => linhas.map((l) => 'M' + l.map(px).join('L')).join('');
const contornos = bairros.features.map((f) => `<path d="${anel(f.geometry).map((r) => 'M' + r.map(px).join('L') + 'Z').join('')}"/>`).join('');
const linhasDe = (sit) => obra.features.filter((f) => f.properties.situacao === sit)
  .flatMap((f) => (f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : [f.geometry.coordinates]));
const svg = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
<g fill="#1c4c8a" stroke="#3d6aa6" stroke-width="1">${contornos}</g>
<path d="${caminho(linhasDe('previsto'))}" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="1.6" stroke-dasharray="3 2.5"/>
<path d="${caminho(linhasDe('andamento'))}" fill="none" stroke="#fff" stroke-width="2.4"/>
<path d="${caminho(linhasDe('executado'))}" fill="none" stroke="#ffd23f" stroke-width="3.2" stroke-linecap="round"/>
</svg>`;

const html = `<!doctype html><html><head><style>
@font-face { font-family: PS; src: url(data:font/woff2;base64,${ps}) format('woff2'); font-weight: 100 900; }
@font-face { font-family: AR; src: url(data:font/woff2;base64,${ar}) format('woff2'); font-weight: 100 900; font-stretch: 62% 125%; }
body { margin: 0; width: 1200px; height: 630px; font-family: PS; color: #fff; display: flex; overflow: hidden;
  background-color: #143f78;
  background-image: linear-gradient(rgb(255 255 255/.09) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255/.09) 1px, transparent 1px),
    linear-gradient(rgb(255 255 255/.04) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255/.04) 1px, transparent 1px);
  background-size: 40px 40px, 40px 40px, 8px 8px, 8px 8px; }
.txt { width: 600px; box-sizing: border-box; padding: 48px 0 44px 60px; display: flex; flex-direction: column; }
.org { display: flex; align-items: center; gap: 16px; }
.org img { width: 46px; } .org b { font-family: AR; font-stretch: 85%; display: block; font-size: 26px; } .org span { color: #c9d8ee; font-size: 19px; }
h1 { font-family: AR; font-stretch: 78%; font-size: 62px; line-height: .95; font-weight: 800; margin: 28px 0 0; }
.num { margin-top: auto; font-size: 25px; color: #dce7f6; line-height: 1.3; }
.num strong { display: block; font-family: AR; font-stretch: 78%; font-size: 92px; line-height: 1; font-weight: 800; color: #ffd23f; }
.barra { position: relative; height: 12px; margin: 22px 0 14px; background: repeating-linear-gradient(90deg, rgb(255 255 255/.8) 0 14px, transparent 14px 22px); }
.barra i { position: absolute; inset: 0 auto 0 0; width: ${pf}%; background: #ffd23f; }
.rod { font-size: 18px; color: #b6c8e2; }
.mapa { flex: 1; display: flex; align-items: center; justify-content: center; }
</style></head><body>
<div class="txt">
  <div class="org"><img src="data:image/png;base64,${brasao}"><div><b>Prefeitura de Niterói</b><span>Secretaria de Conservação e Serviços Públicos</span></div></div>
  <h1>Universalização<br>do saneamento<br>em Niterói</h1>
  <div class="num"><strong>${fmt(feito)} km</strong>de rede coletora instalados, de ${fmt(total)} km previstos até ${meses[+mesFim - 1]}/${anoFim}</div>
  <div class="barra"><i></i></div>
  <div class="rod">Rua por rua no mapa · dados de ${atualizado}</div>
</div>
<div class="mapa">${svg}</div>
</body></html>`;

const b = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.setContent(html);
await p.evaluate(() => document.fonts.ready);
await p.screenshot({ path: new URL('../public/og.png', import.meta.url).pathname });
await b.close();
console.log(`public/og.png gerada (${fmt(feito)} de ${fmt(total)} km)`);
