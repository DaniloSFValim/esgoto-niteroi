import { decimal, esc, inteiro, km, mesCurto } from './formato';

const NS = 'http://www.w3.org/2000/svg';

/* ------------------------------------------------------------ dica (tooltip) */
const dica = document.createElement('div');
dica.className = 'dica';
dica.hidden = true;
dica.setAttribute('role', 'tooltip');
document.body.appendChild(dica);

function mostrarDica(html: string, x: number, y: number) {
  dica.innerHTML = html;
  dica.hidden = false;
  const r = dica.getBoundingClientRect();
  const left = Math.min(window.innerWidth - r.width - 8, Math.max(8, x + 14));
  const top = y - r.height - 12 < 8 ? y + 16 : y - r.height - 12;
  dica.style.left = `${left}px`;
  dica.style.top = `${top}px`;
}
const esconderDica = () => { dica.hidden = true; };

/** Liga a dica a um alvo: mouse, toque e teclado (foco). */
export function comDica(alvo: Element, html: () => string) {
  alvo.addEventListener('pointermove', (e) => { const p = e as PointerEvent; mostrarDica(html(), p.clientX, p.clientY); });
  alvo.addEventListener('pointerleave', esconderDica);
  alvo.addEventListener('focus', () => { const r = alvo.getBoundingClientRect(); mostrarDica(html(), r.left + r.width / 2, r.top); });
  alvo.addEventListener('blur', esconderDica);
}

/* ------------------------------------------------------------ utilidades */
function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}, pai?: Element) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    // var() em atributo de apresentação SVG não vale em todos os navegadores: vai para o style
    if ((k === 'fill' || k === 'stroke') && String(v).includes('var(')) e.style.setProperty(k, String(v));
    else e.setAttribute(k, String(v));
  }
  pai?.appendChild(e);
  return e;
}
function texto(pai: Element, x: number, y: number, t: string, attrs: Record<string, string | number> = {}) {
  const e = el('text', { x, y, ...attrs }, pai);
  e.textContent = t;
  return e;
}
/** Teto "redondo" para o eixo: 1, 2, 2,5 ou 5 × 10^n. */
export function tetoBonito(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return ([1, 2, 2.5, 5, 10].find((m) => m * p >= v) ?? 10) * p;
}
/** Barra com topo arredondado de 4px e base reta, ancorada na linha de base. */
function caminhoBarra(x: number, y: number, w: number, h: number, r = 4) {
  if (h <= 0) return '';
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

/* ------------------------------------------------------------ linha de esgoto da abertura
   Convenção de desenho de projeto: trecho executado em traço cheio, trecho previsto tracejado,
   poços de visita (PV) marcados a cada 10 km. Em HTML para o texto não encolher no celular. */
export function desenharTubo(fig: HTMLElement, feitoM: number, previstoM: number, txt: { feito: string; previsto: string; legenda: string; aria: string }) {
  const total = feitoM + previstoM;
  const pct = (m: number) => (m / total) * 100;
  const pf = pct(feitoM);
  const passoEscala = total > 150_000 ? 50 : 20;
  const pvs: string[] = [];
  const escala: string[] = [];
  for (let k = 0; k * 1000 <= total; k += 10) {
    const feito = k * 1000 <= feitoM;
    pvs.push(`<i class="pv${feito ? ' pv--feito' : ''}" style="left:${pct(k * 1000)}%${feito ? `;--t:${((k * 1000) / feitoM).toFixed(3)}` : ''}"></i>`);
    if (k % passoEscala === 0) escala.push(`<span style="left:${pct(k * 1000)}%">${k === 0 ? '0 km' : k}</span>`);
  }
  fig.setAttribute('role', 'img');
  fig.setAttribute('aria-label', txt.aria);
  fig.style.setProperty('--feito', `${pf}%`);
  fig.innerHTML = `
    <div class="tubo__rotulos" aria-hidden="true">
      <div class="tubo__rotulo tubo__rotulo--feito"><strong>${esc(decimal(feitoM / 1000))}<small> km</small></strong><span>${esc(txt.feito)}</span></div>
      <div class="tubo__rotulo tubo__rotulo--previsto"><strong>${esc(decimal(total / 1000))}<small> km</small></strong><span>${esc(txt.previsto)}</span></div>
    </div>
    <div class="tubo__linha" aria-hidden="true">
      <span class="tubo__feito"></span><span class="tubo__previsto"></span>${pvs.join('')}<span class="tubo__seta"></span>
    </div>
    <div class="tubo__escala" aria-hidden="true">${escala.join('')}</div>
    <figcaption>${esc(txt.legenda)}</figcaption>`;
}

/* ------------------------------------------------------------ barras mensais */
let contaHachura = 0;
export type Serie = { mes: string; valor: number; detalhe?: { nome: string; valor: number }[] };

export function barrasMensais(
  fig: HTMLElement,
  serie: Serie[],
  opc: { unidade: (v: number) => string; titulo: string; cor?: string; teto?: number; compacto?: boolean; legenda?: string },
) {
  fig.replaceChildren();
  const compacto = !!opc.compacto;
  const W = compacto ? 320 : 1000, H = compacto ? 120 : 300;
  const m = compacto ? { t: 8, r: 4, b: 20, l: 4 } : { t: 16, r: 8, b: 28, l: 56 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const teto = opc.teto ?? tetoBonito(Math.max(...serie.map((s) => s.valor), 1));
  const sy = (v: number) => m.t + ih - (v / teto) * ih;
  const bw = iw / serie.length;
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': opc.titulo });
  // previsto = hachura no mesmo tom do executado (não uma segunda cor)
  const idH = `hachura-${++contaHachura}`;
  const pat = el('pattern', { id: idH, width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, el('defs', {}, svg));
  el('rect', { width: 6, height: 6, fill: 'var(--previsto-suave)' }, pat);
  el('line', { x1: 0, y1: 0, x2: 0, y2: 6, stroke: 'var(--previsto)', 'stroke-width': 2.5 }, pat);

  if (!compacto) {
    for (let i = 0; i <= 4; i++) {
      const v = (teto / 4) * i, y = sy(v);
      if (i > 0) el('line', { x1: m.l, x2: W - m.r, y1: y, y2: y, class: 'grade' }, svg);
      texto(svg, m.l - 8, y + 4, opc.unidade(v), { class: 'eixo', 'text-anchor': 'end' });
    }
  }
  const maxIdx = serie.reduce((a, s, i) => (s.valor > serie[a].valor ? i : a), 0);
  serie.forEach((s, i) => {
    const x = m.l + i * bw, w = Math.max(2, bw - (compacto ? 3 : 10)), bx = x + (bw - w) / 2;
    if (s.valor > 0) el('path', { d: caminhoBarra(bx, sy(s.valor), w, sy(0) - sy(s.valor)), fill: opc.cor ?? `url(#${idH})`, stroke: 'var(--previsto)', 'stroke-width': compacto ? 1 : 1.5 }, svg);
    if (!compacto || i % 3 === 0) texto(svg, x + bw / 2, H - m.b + (compacto ? 14 : 18), mesCurto(s.mes), { class: 'eixo', 'text-anchor': 'middle' });
    if (!compacto && i === maxIdx && s.valor > 0) texto(svg, x + bw / 2, sy(s.valor) - 6, opc.unidade(s.valor), { class: 'rotulo-dado', 'text-anchor': 'middle' });
    // alvo maior que a barra, para mouse, toque e teclado
    const alvo = el('rect', compacto
      ? { x, y: m.t, width: bw, height: ih, class: 'alvo', 'aria-hidden': 'true' }
      : { x, y: m.t, width: bw, height: ih, class: 'alvo', tabindex: 0, role: 'img', 'aria-label': `${mesCurto(s.mes)}: ${opc.unidade(s.valor)}` }, svg);
    comDica(alvo, () => {
      const linhas = (s.detalhe ?? []).filter((d) => d.valor > 0).sort((a, b) => b.valor - a.valor)
        .map((d) => `<div>${esc(d.nome)}: ${esc(opc.unidade(d.valor))}</div>`).join('');
      return `<strong>${esc(mesCurto(s.mes))}</strong> · ${esc(opc.unidade(s.valor))}${linhas}`;
    });
  });
  el('line', { x1: m.l, x2: W - m.r, y1: sy(0), y2: sy(0), class: 'base' }, svg);
  fig.appendChild(svg);
  if (opc.legenda) {
    const cap = document.createElement('figcaption');
    cap.textContent = opc.legenda;
    fig.appendChild(cap);
  }
}

/* ------------------------------------------------------------ curva acumulada: previsto x executado (painel) */
export type PontoCurva = { mes: string; previsto_m: number; executado_m: number | null };

export function curvaAcumulada(fig: HTMLElement, serie: PontoCurva[]) {
  fig.replaceChildren();
  // no celular o desenho é mais estreito, para o texto não encolher demais
  const estreito = fig.clientWidth > 0 && fig.clientWidth < 640;
  const W = estreito ? 420 : 1000, H = estreito ? 320 : 300, m = { t: 24, r: estreito ? 12 : 132, b: 40, l: estreito ? 48 : 56 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const n = serie.length;
  const teto = tetoBonito(Math.max(...serie.map((p) => Math.max(p.previsto_m, p.executado_m ?? 0))));
  const sx = (i: number) => m.l + (iw / (n - 1)) * i;
  const sy = (v: number) => m.t + ih - (v / teto) * ih;
  const ult = serie.reduce((a, p, i) => (p.executado_m != null ? i : a), -1);
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img',
    'aria-label': ult >= 0
      ? `Rede coletora acumulada. Até ${mesLongoCurto(serie[ult].mes)}: previsto ${km(serie[ult].previsto_m)}, executado ${km(serie[ult].executado_m!)}. Previsto até ${mesLongoCurto(serie[n - 1].mes)}: ${km(serie[n - 1].previsto_m)}.`
      : 'Rede coletora acumulada prevista' });
  const div = Number.isInteger(teto / 5000) && teto % 4000 !== 0 ? 5 : 4; // 250 km vira 5 × 50 km, não 4 × 62,5
  for (let i = 0; i <= div; i++) {
    const v = (teto / div) * i, y = sy(v);
    if (i > 0) el('line', { x1: m.l, x2: m.l + iw, y1: y, y2: y, class: 'grade' }, svg);
    texto(svg, m.l - 8, y + 4, i === 0 ? '0' : `${decimal(v / 1000, 0)} km`, { class: 'eixo', 'text-anchor': 'end' });
  }
  serie.forEach((p, i) => {
    const mes = Number(p.mes.slice(5, 7));
    if (mes === 1 || (!estreito && (mes === 7 || i === 0))) texto(svg, sx(i), H - m.b + 18, mesCurto(p.mes), { class: 'eixo', 'text-anchor': 'middle' });
    if (mes === 1 || (!estreito && i === 0)) texto(svg, sx(i), H - m.b + 34, p.mes.slice(0, 4), { class: 'eixo', 'text-anchor': 'middle' });
  });
  el('line', { x1: m.l, x2: m.l + iw, y1: sy(0), y2: sy(0), class: 'base' }, svg);

  const linha = (vals: (number | null)[]) => vals.map((v, i) => (v == null ? '' : `${i === 0 || vals[i - 1] == null ? 'M' : 'L'}${sx(i)},${sy(v)}`)).join('');
  if (ult >= 0) {
    // diferença entre o previsto e o executado até hoje, em faixa clara
    const area = serie.slice(0, ult + 1).map((p, i) => `${i ? 'L' : 'M'}${sx(i)},${sy(p.previsto_m)}`).join('')
      + serie.slice(0, ult + 1).map((p, i) => [i, p] as const).reverse().map(([i, p]) => `L${sx(i)},${sy(p.executado_m ?? 0)}`).join('') + 'Z';
    el('path', { d: area, fill: 'var(--previsto-suave)', class: 'curva__atraso' }, svg);
    el('line', { x1: sx(ult), x2: sx(ult), y1: m.t, y2: sy(0), class: 'curva__hoje' }, svg);
  }
  el('path', { d: linha(serie.map((p) => p.previsto_m)), fill: 'none', stroke: 'var(--previsto)', 'stroke-width': 2, 'stroke-dasharray': '6 4' }, svg);
  if (estreito) texto(svg, sx(n - 1), sy(serie[n - 1].previsto_m) - 10, `Previsto: ${km(serie[n - 1].previsto_m)}`, { class: 'rotulo-dado', 'text-anchor': 'end' });
  else texto(svg, sx(n - 1) + 10, sy(serie[n - 1].previsto_m) + 4, `Previsto: ${km(serie[n - 1].previsto_m)}`, { class: 'rotulo-dado' });
  if (ult >= 0) {
    const p = serie[ult];
    el('path', { d: linha(serie.map((q) => q.executado_m)), fill: 'none', stroke: 'var(--executado)', 'stroke-width': 2.5 }, svg);
    el('circle', { cx: sx(ult), cy: sy(p.executado_m!), r: 5, style: 'fill:var(--executado);stroke:var(--papel)', 'stroke-width': 2 }, svg);
    el('circle', { cx: sx(ult), cy: sy(p.previsto_m), r: 4, style: 'fill:var(--papel);stroke:var(--previsto)', 'stroke-width': 2 }, svg);
    texto(svg, sx(ult) + 10, sy(p.executado_m!) + 16, `Executado: ${km(p.executado_m!)}`, { class: 'rotulo-dado' });
    texto(svg, sx(ult) - 10, sy(p.previsto_m) - 8, `Previsto: ${km(p.previsto_m)}`, { class: 'rotulo-dado', 'text-anchor': 'end' });
  }
  serie.forEach((p, i) => {
    const alvo = el('rect', { x: sx(i) - iw / (2 * (n - 1)), y: m.t, width: iw / (n - 1), height: ih, class: 'alvo', tabindex: i === ult || i === n - 1 ? 0 : -1, role: 'img',
      'aria-label': `Até ${mesLongoCurto(p.mes)}: previsto ${km(p.previsto_m)}${p.executado_m != null ? `, executado ${km(p.executado_m)}` : ''}` }, svg);
    comDica(alvo, () => `<strong>Até ${esc(mesLongoCurto(p.mes))}</strong><div>Previsto: ${esc(km(p.previsto_m))}</div>${p.executado_m != null ? `<div>Executado: ${esc(km(p.executado_m))}</div>` : ''}`);
  });
  fig.appendChild(svg);
  const cap = document.createElement('figcaption');
  cap.innerHTML = '<svg width="28" height="10" aria-hidden="true"><line x1="0" y1="5" x2="28" y2="5" style="stroke:var(--executado)" stroke-width="2.5"/></svg> Executado &nbsp; <svg width="28" height="10" aria-hidden="true"><line x1="0" y1="5" x2="28" y2="5" style="stroke:var(--previsto)" stroke-width="2" stroke-dasharray="6 4"/></svg> Previsto &nbsp; <svg width="16" height="10" aria-hidden="true"><rect width="16" height="10" style="fill:var(--previsto-suave)"/></svg> Diferença até hoje. Rede coletora acumulada desde setembro de 2025, segundo o painel da concessionária.';
  fig.appendChild(cap);
}
const mesLongoCurto = (aaaamm: string) => `${mesCurto(aaaamm)}/${aaaamm.slice(0, 4)}`;

/* ------------------------------------------------------------ barras horizontais simples */
export function barrasHorizontais(alvo: HTMLElement, itens: { nome: string; valor: number; dica: string }[], fmt: (v: number) => string) {
  const max = Math.max(...itens.map((i) => i.valor));
  alvo.className = 'barras';
  alvo.replaceChildren();
  for (const i of itens) {
    const linha = document.createElement('div');
    linha.className = 'barras__linha';
    linha.tabIndex = 0;
    linha.setAttribute('aria-label', `${i.nome}: ${fmt(i.valor)}`);
    linha.innerHTML = `<span>${esc(i.nome)}</span><span class="barras__valor">${esc(fmt(i.valor))}</span><span class="barras__barra" style="width:${(i.valor / max) * 100}%"></span>`;
    comDica(linha, () => i.dica);
    alvo.appendChild(linha);
  }
}

export { inteiro };
