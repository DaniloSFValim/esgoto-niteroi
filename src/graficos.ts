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
export function desenharTubo(fig: HTMLElement, feitoM: number, previstoM: number) {
  const total = feitoM + previstoM;
  const pct = (m: number) => (m / total) * 100;
  const pf = pct(feitoM);
  const pvs: string[] = [];
  const escala: string[] = [];
  for (let k = 0; k * 1000 <= total; k += 10) {
    const feito = k * 1000 <= feitoM;
    pvs.push(`<i class="pv${feito ? ' pv--feito' : ''}" style="left:${pct(k * 1000)}%"></i>`);
    if (k % 20 === 0) escala.push(`<span style="left:${pct(k * 1000)}%">${k === 0 ? '0 km' : k}</span>`);
  }
  fig.setAttribute('role', 'img');
  fig.setAttribute('aria-label', `${km(feitoM)} de rede instalados no primeiro ano e mais ${km(previstoM)} previstos para 2027.`);
  fig.style.setProperty('--feito', `${pf}%`);
  fig.innerHTML = `
    <div class="tubo__rotulos" aria-hidden="true">
      <div class="tubo__rotulo tubo__rotulo--feito"><strong>${esc(decimal(feitoM / 1000))}<small> km</small></strong><span>instalados no primeiro ano</span></div>
      <div class="tubo__rotulo tubo__rotulo--previsto"><strong>+${esc(decimal(previstoM / 1000))}<small> km</small></strong><span>previstos para 2027</span></div>
    </div>
    <div class="tubo__linha" aria-hidden="true">
      <span class="tubo__feito"></span><span class="tubo__previsto"></span>${pvs.join('')}<span class="tubo__seta"></span>
    </div>
    <div class="tubo__escala" aria-hidden="true">${escala.join('')}</div>
    <figcaption>Rede coletora em quilômetros. Traço cheio: instalada de novembro de 2025 a dezembro de 2026. Tracejado: prevista para 2027. Cada círculo marca 10 km.</figcaption>`;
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

/* ------------------------------------------------------------ previsto x realizado (acumulado) */
export function acumulado(fig: HTMLElement, meses: string[], previsto: number[], realizado: (number | null)[]) {
  fig.replaceChildren();
  const W = 1000, H = 280, m = { t: 20, r: 120, b: 28, l: 56 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;
  const acP = previsto.reduce<number[]>((a, v) => [...a, (a.at(-1) ?? 0) + v], []);
  const acR: (number | null)[] = [];
  let soma = 0;
  realizado.forEach((v) => { if (v == null) acR.push(null); else { soma += v; acR.push(soma); } });
  const teto = tetoBonito(Math.max(...acP, ...(acR.filter((v) => v != null) as number[])));
  const sx = (i: number) => m.l + (iw / (meses.length - 1)) * i;
  const sy = (v: number) => m.t + ih - (v / teto) * ih;
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Rede coletora acumulada em 2027: previsto e realizado' });
  for (let i = 0; i <= 4; i++) {
    const v = (teto / 4) * i, y = sy(v);
    if (i > 0) el('line', { x1: m.l, x2: m.l + iw, y1: y, y2: y, class: 'grade' }, svg);
    texto(svg, m.l - 8, y + 4, i === 0 ? '0' : `${decimal(v / 1000, 0)} km`, { class: 'eixo', 'text-anchor': 'end' });
  }
  meses.forEach((mm, i) => texto(svg, sx(i), H - 8, mesCurto(mm), { class: 'eixo', 'text-anchor': 'middle' }));
  el('line', { x1: m.l, x2: m.l + iw, y1: sy(0), y2: sy(0), class: 'base' }, svg);

  const linha = (vals: (number | null)[]) => vals.map((v, i) => (v == null ? '' : `${i === 0 || vals[i - 1] == null ? 'M' : 'L'}${sx(i)},${sy(v)}`)).join('');
  el('path', { d: linha(acP), fill: 'none', stroke: 'var(--previsto)', 'stroke-width': 2, 'stroke-dasharray': '6 4' }, svg);
  const ultP = acP.length - 1;
  texto(svg, sx(ultP) + 10, sy(acP[ultP]) + 4, `Previsto: ${km(acP[ultP])}`, { class: 'rotulo-dado' });
  const temReal = acR.some((v) => v != null);
  if (temReal) {
    el('path', { d: linha(acR), fill: 'none', stroke: 'var(--executado)', 'stroke-width': 2 }, svg);
    const ult = acR.reduce<number>((a, v, i) => (v != null ? i : a), 0);
    el('circle', { cx: sx(ult), cy: sy(acR[ult]!), r: 5, style: 'fill:var(--executado);stroke:var(--papel)', 'stroke-width': 2 }, svg);
    texto(svg, sx(ult) + 10, sy(acR[ult]!) + 4, `Realizado: ${km(acR[ult]!)}`, { class: 'rotulo-dado' });
  }
  meses.forEach((mm, i) => {
    const alvo = el('rect', { x: sx(i) - iw / 22, y: m.t, width: iw / 11, height: ih, class: 'alvo', tabindex: 0, role: 'img',
      'aria-label': `${mesCurto(mm)}: previsto ${km(acP[i])}${acR[i] != null ? `, realizado ${km(acR[i]!)}` : ''}` }, svg);
    comDica(alvo, () => `<strong>Até ${esc(mesCurto(mm))}</strong><div>Previsto: ${esc(km(acP[i]))}</div>${acR[i] != null ? `<div>Realizado: ${esc(km(acR[i]!))}</div>` : ''}`);
  });
  fig.appendChild(svg);
  const cap = document.createElement('figcaption');
  cap.innerHTML = '<svg width="28" height="10" aria-hidden="true"><line x1="0" y1="5" x2="28" y2="5" style="stroke:var(--previsto)" stroke-width="2" stroke-dasharray="6 4"/></svg> Previsto (cronograma da concessionária) &nbsp; <svg width="28" height="10" aria-hidden="true"><line x1="0" y1="5" x2="28" y2="5" style="stroke:var(--executado)" stroke-width="2"/></svg> Realizado (relatórios da concessionária)';
  fig.appendChild(cap);
}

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
