import maplibregl, { type Map as Mapa } from 'maplibre-gl';
import { esc, inteiro, km, metros, semAcento } from './formato';
import { irParaParte } from './partes';
import { chaveBacia, faixaMeses, periodo, resumirBacias, type Bacia2027 } from './bacias2027';

type PropsBairro = { nome: string; regiao: string; rede_m: number; ligacoes: number; logradouros: number; centro: [number, number] };
type FC = GeoJSON.FeatureCollection<GeoJSON.Geometry, PropsBairro>;

/** Cores do mapa lidas dos tokens do CSS, para seguir o modo claro ou escuro. */
function cores(base: Element = document.documentElement) {
  const css = getComputedStyle(base);
  const v = (n: string) => css.getPropertyValue(n).trim();
  return {
    agua: v('--agua'), bairro: v('--bairro'), bairroSem: v('--bairro-sem'), linha: v('--bairro-linha'),
    destaque: v('--destaque'), executado: v('--executado'), previsto: v('--previsto'), papel: v('--papel'), tinta: v('--tinta'), tinta2: v('--tinta-2'),
    rede: v('--rede-existente'), ete: v('--petroleo-ete'), comunidade: v('--comunidade') || '#ff9ecb', contorno: v('--contorno') || '#0a2347',
    rua: v('--rua') || '#2c5a96', ruaPrincipal: v('--rua-principal') || '#3a6aa8',
  };
}

type PropsEte = { nome: string; capacidade: string | null; bairro: string; atende: string | null; tratamento: string | null };

type PropsRua = { c: string; n?: string };
let pronto: (v: { mapa: Mapa; ruas: GeoJSON.FeatureCollection<GeoJSON.LineString | GeoJSON.MultiLineString, PropsRua>; centros: Map<string, [number, number]>; tela: HTMLElement }) => void;
const mapaPronto = new Promise<Parameters<typeof pronto>[0]>((r) => { pronto = r; });

const ABREV: Record<string, string> = {
  av: 'avenida', r: 'rua', tv: 'travessa', trav: 'travessa', est: 'estrada', estr: 'estrada', pca: 'praca', al: 'alameda', lad: 'ladeira',
  prof: 'professor', profa: 'professora', dr: 'doutor', dra: 'doutora', cel: 'coronel', gen: 'general', des: 'desembargador', eng: 'engenheiro',
  pres: 'presidente', sta: 'santa', sto: 'santo', pe: 'padre', mal: 'marechal', alm: 'almirante', cap: 'capitao', ten: 'tenente', sen: 'senador',
  dep: 'deputado', ver: 'vereador', min: 'ministro', gov: 'governador', cmte: 'comandante', com: 'comandante',
};
const TIPOS = new Set(['rua', 'avenida', 'travessa', 'estrada', 'praca', 'alameda', 'ladeira', 'beco', 'servidao', 'rodovia', 'largo', 'vila', 'caminho', 'acesso', 'via', 'viela', 'escadaria', 'parque']);
/** "Av. Prof. João Brasil" e "Avenida Professor João Brasil" viram "professor joao brasil". */
export function nucleoNome(nome: string) {
  const p = semAcento(nome).replace(/\(.*?\)/g, ' ').split('/')[0].replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).map((w) => ABREV[w] ?? w);
  while (p.length > 1 && TIPOS.has(p[0])) p.shift();
  return p.filter((w) => !['da', 'de', 'do', 'das', 'dos', 'e'].includes(w)).join(' ');
}

/** Destaca no mapa a rua com esse nome. Se houver mais de uma, fica a mais perto do bairro informado. */
export async function destacarRua(nome: string, bairro?: string | null, info?: { selo: string; texto: string; voltar: () => void }) {
  const { mapa, ruas, centros, tela } = await mapaPronto;
  const alvo = nucleoNome(nome);
  if (!alvo) return false;
  let achadas = ruas.features.filter((f) => f.properties.n && nucleoNome(f.properties.n) === alvo);
  if (!achadas.length) return false;
  const pontos = (f: GeoJSON.Feature<GeoJSON.LineString | GeoJSON.MultiLineString>) =>
    (f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates).flat() as [number, number][];
  const dist = (a: [number, number], b: [number, number]) => Math.hypot((a[0] - b[0]) * 0.92, a[1] - b[1]);
  const centro = bairro ? centros.get(semAcento(bairro)) : undefined;
  if (centro && achadas.length > 1) {
    const d = achadas.map((f) => Math.min(...pontos(f).map((p) => dist(p, centro))));
    const menor = Math.min(...d);
    achadas = achadas.filter((_, i) => d[i] <= menor + 0.01);
  }
  const todos = achadas.flatMap(pontos);
  const xs = todos.map((p) => p[0]), ys = todos.map((p) => p[1]);
  (mapa.getSource('rua-destaque') as maplibregl.GeoJSONSource).setData({ type: 'FeatureCollection', features: achadas });
  irParaParte('mapa');
  tela.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  mapa.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], { padding: { top: 60, left: 40, right: 40, bottom: 170 }, maxZoom: 16.5, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 2200 });
  // o cartão da rua vai junto para o mapa, com o caminho de volta à lista
  tela.querySelector('.rua-card')?.remove();
  fecharRuasBairro(tela);
  if (info) {
    const card = document.createElement('div');
    card.className = 'rua-card';
    card.setAttribute('role', 'status');
    card.innerHTML = `<button type="button" class="rua-card__fechar" aria-label="Fechar">×</button><strong>${esc(nome)}</strong><span class="achado__selo">${esc(info.selo)}</span><span class="rua-card__texto">${esc(info.texto)}</span><button type="button" class="rua-card__voltar">← Voltar à lista</button>`;
    const fechar = () => { card.remove(); tela.classList.remove('com-rua'); (mapa.getSource('rua-destaque') as maplibregl.GeoJSONSource).setData({ type: 'FeatureCollection', features: [] }); };
    card.querySelector('.rua-card__fechar')!.addEventListener('click', fechar);
    card.querySelector('.rua-card__voltar')!.addEventListener('click', info.voltar);
    tela.appendChild(card);
    tela.classList.add('com-rua');
  }
  return true;
}

const caixaBairro = new Map<string, [[number, number], [number, number]]>();
function fecharRuasBairro(tela: HTMLElement) {
  tela.querySelector('.bairro-card')?.remove();
  tela.classList.remove('com-bairro');
}

export type RuaDoBairro = { nome: string; valor: string; texto: string; selo: string };
/** Cartão sobre o mapa com as ruas que receberam rede no bairro; cada rua acende no mapa. */
export async function mostrarRuasBairro(bairro: string, ruas: RuaDoBairro[]) {
  const { mapa, tela } = await mapaPronto;
  fecharRuasBairro(tela);
  tela.querySelector('.rua-card')?.remove();
  tela.classList.remove('com-rua');
  document.querySelectorAll('.maplibregl-popup').forEach((p) => p.remove());
  const card = document.createElement('section');
  card.className = 'bairro-card';
  card.setAttribute('aria-label', `Ruas com rede instalada em ${bairro}`);
  card.innerHTML = `<div class="bairro-card__cab"><h3>${esc(bairro)}</h3><p>${ruas.length ? `${ruas.length} ${ruas.length === 1 ? 'rua recebeu' : 'ruas receberam'} rede no primeiro ano. Escolha uma rua para vê-la no mapa.` : 'Nenhuma rua deste bairro na lista do primeiro ano.'}</p>
    <button type="button" class="rua-card__fechar" aria-label="Fechar">×</button></div>
    <ul>${ruas.map((r, i) => `<li><button type="button" data-i="${i}"><span>${esc(r.nome)}</span><span>${esc(r.valor)}</span></button></li>`).join('')}</ul>
    <div class="bairro-card__pe"><a href="/numeros?bairro=${encodeURIComponent(bairro)}#ruas">Ver na lista completa</a></div>`;
  card.querySelector('.rua-card__fechar')!.addEventListener('click', () => fecharRuasBairro(tela));
  card.querySelector('ul')!.addEventListener('click', async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-i]');
    if (!b) return;
    const r = ruas[Number(b.dataset.i)];
    const ok = await destacarRua(r.nome, bairro, { selo: r.selo, texto: r.texto, voltar: () => { void mostrarRuasBairro(bairro, ruas); } });
    if (!ok) { b.querySelector('span:nth-child(2)')!.textContent = 'fora do mapa de ruas'; b.disabled = true; }
  });
  card.addEventListener('keydown', (e) => { if (e.key === 'Escape') fecharRuasBairro(tela); });
  tela.appendChild(card);
  tela.classList.add('com-bairro');
  (card.querySelector<HTMLElement>('ul button') ?? card.querySelector<HTMLElement>('.rua-card__fechar'))?.focus({ preventScroll: true } as FocusOptions);
  // o bairro continua em destaque no mapa, enquadrado ao lado do cartão
  if (mapa.getLayer('bairro-destaque')) mapa.setFilter('bairro-destaque', ['==', ['get', 'nome'], bairro]);
  const caixa = caixaBairro.get(bairro);
  if (caixa) {
    const celular = matchMedia('(max-width: 900px)').matches;
    const lado = card.offsetWidth + 40;
    mapa.fitBounds(caixa, { padding: celular ? { top: Math.min(tela.clientHeight * 0.3, (tela.parentElement?.querySelector<HTMLElement>('h1')?.offsetHeight ?? 60) - 20), bottom: card.offsetHeight + 60, left: 30, right: 30 } : { top: 40, bottom: 40, left: lado, right: 40 },
      maxZoom: 15.5, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1200 });
  }
}

export async function montarMapa(tela: HTMLElement, legenda: HTMLElement, ranking?: HTMLElement | null, listaEtes?: HTMLElement | null) {
  const c = cores(tela);
  const geo: FC = await fetch('/dados/bairros.geojson').then((r) => r.json());
  const comRede = geo.features.filter((f) => f.properties.rede_m > 0).sort((a, b) => b.properties.rede_m - a.properties.rede_m);
  const max = comRede[0].properties.rede_m;

  // um rótulo por bairro, no centro da maior parte (o polígono repetiria o nome em ilhas e enclaves)
  const rotulos: GeoJSON.FeatureCollection<GeoJSON.Point, PropsBairro> = {
    type: 'FeatureCollection',
    features: geo.features.map((f) => ({ type: 'Feature', properties: f.properties, geometry: { type: 'Point', coordinates: f.properties.centro } })),
  };

  // limites do município
  let [o, s, l, n] = [180, 90, -180, -90];
  const varre = (c: unknown): void => {
    if (typeof (c as number[])[0] === 'number') {
      const [x, y] = c as number[];
      o = Math.min(o, x); l = Math.max(l, x); s = Math.min(s, y); n = Math.max(n, y);
    } else (c as unknown[]).forEach(varre);
  };
  geo.features.forEach((f) => varre((f.geometry as GeoJSON.Polygon).coordinates));
  for (const f of geo.features) {
    const pts = (f.geometry.type === 'Polygon' ? f.geometry.coordinates.flat() : f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates.flat(2) : []) as number[][];
    if (!pts.length) continue;
    const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
    caixaBairro.set(f.properties.nome, [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]]);
  }

  const titulo = tela.parentElement?.querySelector<HTMLElement>('h1');
  const sobreposto = !!titulo && getComputedStyle(titulo).gridRow === getComputedStyle(tela).gridRow && matchMedia('(max-width: 900px)').matches;
  const margemMapa = sobreposto ? { top: Math.min(titulo!.offsetHeight - 30, tela.clientHeight * 0.3), bottom: 90, left: 16, right: 16 } : 24;
  const mapa: Mapa = new maplibregl.Map({
    container: tela,
    bounds: [[o, s], [l, n]],
    fitBoundsOptions: { padding: margemMapa },
    maxBounds: [[o - 0.15, s - 0.1], [l + 0.15, n + 0.1]],
    attributionControl: { compact: true, customAttribution: 'Limites de bairros: Prefeitura de Niterói. Rede existente, ETEs e traçado da obra: Águas de Niterói. Logradouros: SIGeo, Prefeitura de Niterói' },
    cooperativeGestures: true,
    locale: {
      'CooperativeGesturesHandler.WindowsHelpText': 'Use Ctrl + rolagem para aproximar o mapa',
      'CooperativeGesturesHandler.MacHelpText': 'Use ⌘ + rolagem para aproximar o mapa',
      'CooperativeGesturesHandler.MobileHelpText': 'Use dois dedos para mover o mapa',
      'NavigationControl.ZoomIn': 'Aproximar',
      'NavigationControl.ZoomOut': 'Afastar',
      'NavigationControl.ResetBearing': 'Voltar ao norte',
      'GeolocateControl.FindMyLocation': 'Perto de mim',
      'GeolocateControl.LocationNotAvailable': 'Localização indisponível',
    },
    style: {
      version: 8,
      glyphs: '/mapa/fontes/{fontstack}/{range}.pbf',
      sources: {
        bairros: { type: 'geojson', data: geo },
        rotulos: { type: 'geojson', data: rotulos },
        rede: { type: 'geojson', data: '/dados/rede-esgoto-existente.geojson' },
        etes: { type: 'geojson', data: '/dados/etes.geojson' },
        obra: { type: 'geojson', data: '/dados/obra.geojson' },
        comunidades: { type: 'geojson', data: '/dados/comunidades.geojson' },
      },
      layers: [
        { id: 'agua', type: 'background', paint: { 'background-color': c.agua } },
        { id: 'bairros', type: 'fill', source: 'bairros', paint: { 'fill-color': ['case', ['>', ['get', 'rede_m'], 0], c.bairro, c.bairroSem] } },
        { id: 'bairros-linha', type: 'line', source: 'bairros', paint: { 'line-color': c.linha, 'line-width': 0.8 } },
        // Hierarquia: base (bairros e ruas) recuada em tons de azul; contexto (rede antiga, comunidades) em cores próprias;
        // a obra por cima, com contorno escuro para não se misturar com nada.
        // comunidades (SIGeo, Urbanismo): hachura rosa com contorno cheio, desligada no início
        { id: 'comunidades', type: 'fill', source: 'comunidades', layout: { visibility: 'none' }, paint: { 'fill-pattern': 'hachura' } },
        { id: 'comunidades-linha', type: 'line', source: 'comunidades', layout: { visibility: 'none' }, paint: { 'line-color': c.comunidade, 'line-opacity': 0.95, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.8, 15, 1.8] } },
        // rede existente (cadastro anterior à universalização): ciano fino, por baixo de tudo o que é novo
        { id: 'rede', type: 'line', source: 'rede', layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': c.rede, 'line-opacity': 0.8, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.5, 13, 1, 16, 2.2] } },
        // lugar escolhido no "Ir para": o resto da cidade escurece e o lugar ganha contorno
        { id: 'bairro-mascara', type: 'fill', source: 'bairros', filter: ['==', ['get', 'nome'], '\u0000'], paint: { 'fill-color': c.agua, 'fill-opacity': 0.55 } },
        { id: 'bairro-foco', type: 'fill', source: 'bairros', filter: ['==', ['get', 'nome'], ''], paint: { 'fill-color': c.tinta, 'fill-opacity': 0.06 } },
        { id: 'comunidade-destaque', type: 'line', source: 'comunidades', filter: ['==', ['get', 'nome'], '\u0000'], paint: { 'line-color': c.comunidade, 'line-width': 3.4 } },
        { id: 'bairro-destaque', type: 'line', source: 'bairros', filter: ['==', ['get', 'nome'], ''], paint: { 'line-color': c.destaque, 'line-width': 2.2 } },
        // traçado do projeto da universalização (painel da concessionária): contorno escuro por baixo, previsto tracejado, executado cheio
        { id: 'obra-contorno', type: 'line', source: 'obra', layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': c.contorno, 'line-opacity': 0.85, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, ['match', ['get', 'situacao'], 'previsto', 2.6, 4.6], 13, ['match', ['get', 'situacao'], 'previsto', 3.8, 6.4], 16, ['match', ['get', 'situacao'], 'previsto', 5.6, 10]] } },
        { id: 'obra-previsto', type: 'line', source: 'obra', filter: ['==', ['get', 'situacao'], 'previsto'], layout: { 'line-cap': 'butt', 'line-join': 'round' },
          paint: { 'line-color': c.previsto, 'line-opacity': 0.95, 'line-dasharray': [2.2, 1.4], 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.1, 13, 2, 16, 3.4] } },
        { id: 'obra-andamento', type: 'line', source: 'obra', filter: ['==', ['get', 'situacao'], 'andamento'], layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': c.destaque, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2, 13, 3.4, 16, 5.6] } },
        { id: 'obra-executado', type: 'line', source: 'obra', filter: ['==', ['get', 'situacao'], 'executado'], layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': c.executado, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2.8, 13, 4.4, 16, 7.4] } },
        {
          id: 'etes', type: 'circle', source: 'etes',
          paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 4.5, 14, 8], 'circle-color': c.ete,
            'circle-stroke-color': c.papel, 'circle-stroke-width': 2 },
        },
        {
          id: 'nomes', type: 'symbol', source: 'rotulos',
          layout: {
            'text-field': ['get', 'nome'], 'text-font': ['Noto Sans Regular'], 'text-size': 11,
            'text-max-width': 7, 'text-variable-anchor': ['center', 'top', 'bottom'], 'text-radial-offset': 0.6,
          },
          paint: {
            'text-color': c.tinta2,
            'text-halo-color': c.papel,
            'text-halo-width': 1.2,
          },
        },
      ],
    },
  });
  // troca de modo claro/escuro com a página aberta
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    const n = cores(tela);
    mapa.setPaintProperty('agua', 'background-color', n.agua);
    mapa.setPaintProperty('bairros', 'fill-color', ['case', ['>', ['get', 'rede_m'], 0], n.bairro, n.bairroSem]);
    mapa.setPaintProperty('bairros-linha', 'line-color', n.linha);
    mapa.setPaintProperty('bairro-destaque', 'line-color', n.destaque);
    mapa.setPaintProperty('rede', 'line-color', n.rede);
    mapa.setPaintProperty('etes', 'circle-color', n.ete);
    mapa.setPaintProperty('etes', 'circle-stroke-color', n.papel);
    mapa.setPaintProperty('obra-previsto', 'line-color', n.previsto);
    mapa.setPaintProperty('obra-andamento', 'line-color', n.destaque);
    mapa.setPaintProperty('obra-executado', 'line-color', n.executado);
    mapa.setPaintProperty('nomes', 'text-color', n.tinta2);
    mapa.setPaintProperty('nomes', 'text-halo-color', n.papel);
  });
  // hachura das comunidades: linhas a 45°, desenhada aqui para não depender de arquivo de imagem
  mapa.on('styleimagemissing', (e) => {
    if (e.id !== 'hachura' || mapa.hasImage('hachura')) return;
    const t = 12, cv = document.createElement('canvas');
    cv.width = cv.height = t * 2;
    const g = cv.getContext('2d')!;
    g.fillStyle = c.comunidade; g.globalAlpha = 0.14; g.fillRect(0, 0, t * 2, t * 2);
    g.globalAlpha = 0.75; g.strokeStyle = c.comunidade; g.lineWidth = 2.2;
    g.beginPath();
    for (let k = -2; k <= 2; k++) { g.moveTo(k * t, t * 2); g.lineTo(k * t + t * 2, 0); }
    g.stroke();
    mapa.addImage('hachura', g.getImageData(0, 0, t * 2, t * 2), { pixelRatio: 2 });
  });
  mapa.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  // "Perto de mim": a localização fica só no aparelho; nada é enviado a servidor
  const geo_ = new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true, timeout: 15000 }, fitBoundsOptions: { maxZoom: 15.5 }, showAccuracyCircle: false });
  mapa.addControl(geo_, 'top-right');
  // o MapLibre só dá nome ao botão depois de checar o suporte (assíncrono): nomear já, para leitores de tela
  tela.querySelector('.maplibregl-ctrl-geolocate')?.setAttribute('aria-label', 'Perto de mim');

  // a atribuição começa recolhida (o botão "i" abre), para não cobrir o mapa no celular
  mapa.once('load', () => tela.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
  // arruamento oficial (SIGeo): entra por baixo da obra quando o arquivo existe; sem ele, o mapa segue igual
  mapa.once('load', async () => {
    const ruas = await fetch('/dados/ruas.geojson').then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (!ruas) return;
    const k = cores(tela);
    mapa.addSource('ruas', { type: 'geojson', data: ruas });
    const largura = (a: number, b: number, d: number) => ['interpolate', ['exponential', 1.6], ['zoom'], 11, a, 14, b, 17, d] as unknown as number;
    mapa.addLayer({ id: 'ruas-local', type: 'line', source: 'ruas', filter: ['==', ['get', 'c'], 'local'], minzoom: 11.5,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': k.rua, 'line-opacity': ['interpolate', ['linear'], ['zoom'], 11.5, 0.35, 14, 0.8], 'line-width': largura(0.3, 1.2, 6) } }, 'bairros-linha');
    mapa.addLayer({ id: 'ruas-coletora', type: 'line', source: 'ruas', filter: ['==', ['get', 'c'], 'coletora'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': k.rua, 'line-opacity': 0.9, 'line-width': largura(0.6, 2, 9) } }, 'bairros-linha');
    mapa.addLayer({ id: 'ruas-principal', type: 'line', source: 'ruas', filter: ['==', ['get', 'c'], 'principal'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': k.ruaPrincipal, 'line-opacity': 1, 'line-width': largura(1, 3, 12) } }, 'bairros-linha');
    mapa.addLayer({ id: 'ruas-nomes', type: 'symbol', source: 'ruas', minzoom: 14.5, filter: ['has', 'n'],
      layout: { 'symbol-placement': 'line', 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 14.5, 10, 17, 13], 'text-max-angle': 30, 'symbol-spacing': 300 },
      paint: { 'text-color': k.tinta2, 'text-halo-color': k.papel, 'text-halo-width': 1.4 } }, 'etes');
    // os nomes dos bairros saem quando os das ruas entram
    mapa.setLayerZoomRange('nomes', 0, 15);
    // rua procurada na busca: um halo claro largo por baixo da obra, que continua com a sua cor
    mapa.addSource('rua-destaque', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    mapa.addLayer({ id: 'rua-destaque-halo', type: 'line', source: 'rua-destaque', layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': k.tinta, 'line-opacity': 0.5, 'line-blur': 1.5, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 9, 16, 22] } }, 'obra-previsto');
    pronto({ mapa, ruas, centros: new Map(geo.features.map((f) => [semAcento(f.properties.nome), f.properties.centro])), tela });
  });

  // as listas ficam abaixo, longe do mapa: ao escolher um item, a página volta ao mapa
  const levarAoMapa = () => {
    irParaParte('mapa');
    const r = tela.getBoundingClientRect();
    if (r.top < 0 || r.bottom > innerHeight) tela.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  const popup = new maplibregl.Popup({ closeButton: true, maxWidth: '260px' });
  const conteudo = (p: PropsBairro) =>
    `<div class="popup"><strong>${esc(p.nome)}</strong>${esc(metros(p.rede_m))} de rede<br>${esc(inteiro(p.ligacoes))} ligações · ${esc(p.logradouros)} ${p.logradouros === 1 ? 'logradouro' : 'logradouros'}<br><button type="button" data-bairro="${esc(p.nome)}">Ver as ruas deste bairro</button></div>`;

  const botoes = new Map<string, HTMLButtonElement>();
  const selecionar = (p: PropsBairro, voar: boolean) => {
    mapa.setFilter('bairro-destaque', ['==', ['get', 'nome'], p.nome]);
    popup.setLngLat(p.centro).setHTML(conteudo(p)).addTo(mapa);
    if (voar) { levarAoMapa(); mapa.easeTo({ center: p.centro, zoom: Math.max(mapa.getZoom(), 12.5) }); }
    botoes.forEach((b, nome) => b.setAttribute('aria-pressed', String(nome === p.nome)));
  };
  // o botão do popup é recriado a cada setHTML: escuta delegada no contêiner do mapa
  tela.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-bairro]');
    if (b) window.dispatchEvent(new CustomEvent('ver-bairro', { detail: b.dataset.bairro }));
  });
  popup.on('close', () => {
    mapa.setFilter('bairro-destaque', ['==', ['get', 'nome'], '']);
    botoes.forEach((b) => b.setAttribute('aria-pressed', 'false'));
  });

  mapa.on('click', 'bairros', (e) => {
    if (mapa.queryRenderedFeatures(e.point, { layers: ['etes'] }).length) return;
    if (mapa.getLayoutProperty('comunidades', 'visibility') === 'visible' && mapa.queryRenderedFeatures(e.point, { layers: ['comunidades'] }).length) return;
    const p = parse(e.features![0].properties);
    if (p.rede_m > 0) selecionar(p, false);
  });
  mapa.on('click', 'comunidades', (e) => {
    if (mapa.queryRenderedFeatures(e.point, { layers: ['etes'] }).length) return;
    const p = e.features![0].properties as { nome: string | null };
    popup.setLngLat(e.lngLat).setHTML(`<div class="popup"><strong>${esc(p.nome ?? 'Comunidade sem nome no cadastro')}</strong><span class="popup__nota">Comunidade, delimitação da Prefeitura (SIGeo).</span></div>`).addTo(mapa);
  });
  for (const camada of ['etes', 'comunidades']) {
    mapa.on('mouseenter', camada, () => { mapa.getCanvas().style.cursor = 'pointer'; });
    mapa.on('mouseleave', camada, () => { mapa.getCanvas().style.cursor = ''; });
  }

  // estações de tratamento: popup no mapa e lista ao lado (teclado e leitor de tela)
  const conteudoEte = (p: PropsEte) => `<div class="popup"><strong>${esc(p.nome)}</strong>${p.capacidade ? `Capacidade: ${esc(p.capacidade)}<br>` : ''}${p.atende ? `Atende: ${esc(p.atende)}<br>` : ''}${p.tratamento ? `<span class="popup__nota">${esc(p.tratamento)}</span>` : ''}</div>`;
  const abrirEte = (p: PropsEte, lnglat: [number, number], voar: boolean) => {
    mapa.setFilter('bairro-destaque', ['==', ['get', 'nome'], '']);
    botoes.forEach((b) => b.setAttribute('aria-pressed', 'false'));
    popup.setLngLat(lnglat).setHTML(conteudoEte(p)).addTo(mapa);
    if (voar) { levarAoMapa(); mapa.easeTo({ center: lnglat, zoom: Math.max(mapa.getZoom(), 12.5) }); }
  };
  mapa.on('click', 'etes', (e) => {
    const f = e.features![0];
    abrirEte(f.properties as PropsEte, (f.geometry as GeoJSON.Point).coordinates as [number, number], false);
  });
  if (listaEtes) {
    const etes: GeoJSON.FeatureCollection<GeoJSON.Point, PropsEte> = await fetch('/dados/etes.geojson').then((r) => r.json());
    listaEtes.replaceChildren(...etes.features.map((f) => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.innerHTML = `<span>${esc(f.properties.nome)}</span><span>${esc(f.properties.capacidade ?? '')}</span>`;
      b.addEventListener('click', () => abrirEte(f.properties, f.geometry.coordinates as [number, number], true));
      li.appendChild(b);
      return li;
    }));
  }

  // legenda: situação dos trechos, com os quilômetros de cada uma
  const obra: GeoJSON.FeatureCollection<GeoJSON.MultiLineString, { situacao: string; km: number; bacia: string | null }> | null =
    await fetch('/dados/obra.geojson').then((r) => (r.ok ? r.json() : null)).catch(() => null);
  // botão visível com texto; o controle do MapLibre (ícone) faz o mesmo
  const perto = document.createElement('button');
  perto.type = 'button';
  perto.className = 'perto';
  perto.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="4"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>Perto de mim';
  tela.appendChild(perto);
  const fimPerto = () => { perto.disabled = false; perto.lastChild!.textContent = 'Perto de mim'; };
  perto.addEventListener('click', () => {
    if (!('geolocation' in navigator)) { perto.lastChild!.textContent = 'Localização indisponível'; return; }
    perto.disabled = true;
    perto.lastChild!.textContent = 'Localizando…';
    geo_.trigger();
  });
  geo_.on('error', () => {
    fimPerto();
    popup.setLngLat(mapa.getCenter()).setHTML('<div class="popup"><strong>Não foi possível saber onde você está</strong>Confira se o navegador tem permissão para usar a localização. Também dá para buscar pelo nome da rua, logo abaixo do mapa.</div>').addTo(mapa);
  });
  geo_.on('geolocate', (e: GeolocationPosition) => {
    fimPerto();
    const aqui: [number, number] = [e.coords.longitude, e.coords.latitude];
    const dentro = aqui[0] > o && aqui[0] < l && aqui[1] > s && aqui[1] < n;
    popup.setLngLat(aqui).setHTML(`<div class="popup">${dentro ? resumoPerto(aqui, obra) : '<strong>Você parece estar fora de Niterói</strong>O mapa mostra só a rede da cidade.'}</div>`).addTo(mapa);
  });

  // ---------------------------------------------------------------- filtros do mapa
  // Cada trecho do traçado (uma linha do MultiLineString) recebe bairro e comunidade pelo vértice do meio.
  // Os comprimentos são reescalados para que a soma por grupo bata com o km informado pela concessionária.
  type Trecho = { c: number[][]; sit: string; bacia: string | null; bairro: string | null; com: string | null | undefined; m: number };
  const caixaDe = (pts: number[][]) => { let x0 = 180, y0 = 90, x1 = -180, y1 = -90; for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return [x0, y0, x1, y1]; };
  const pontos = (g: GeoJSON.Geometry): number[][] => {
    const out: number[][] = [];
    const varre = (c: unknown): void => { if (typeof (c as number[])[0] === 'number') out.push(c as number[]); else (c as unknown[]).forEach(varre); };
    if ('coordinates' in g) varre(g.coordinates);
    return out;
  };
  const aneis = (g: GeoJSON.Geometry): number[][][] => (g.type === 'Polygon' ? g.coordinates : g.type === 'MultiPolygon' ? g.coordinates.flat() : []);
  const dentro = (p: number[], rs: number[][][]) => {
    let d = false;
    for (const r of rs) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i], [xj, yj] = r[j];
      if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) d = !d;
    }
    return d;
  };
  type Area = { nome: string | null; caixa: number[]; aneis: number[][][] };
  const areas = (fs: GeoJSON.Feature[]): Area[] => fs.map((f) => ({ nome: (f.properties?.nome as string | null) ?? null, caixa: caixaDe(pontos(f.geometry)), aneis: aneis(f.geometry) }));
  const achar = (p: number[], as: Area[]) => as.find((a) => p[0] >= a.caixa[0] && p[0] <= a.caixa[2] && p[1] >= a.caixa[1] && p[1] <= a.caixa[3] && dentro(p, a.aneis));
  const R = 6371000, rad = Math.PI / 180;
  const comp = (c: number[][]) => c.slice(1).reduce((s, q, i) => { const p = c[i]; return s + R * rad * Math.hypot((q[0] - p[0]) * Math.cos(p[1] * rad), q[1] - p[1]); }, 0);

  const [painel, comunidadesFC, dados] = await Promise.all([
    fetch('/dados/painel.json').then((r) => (r.ok ? r.json() : null)).catch(() => null) as Promise<{ executado: { rede_m: number }; por_bacia: { bacia: string; rede_m: number; ligacoes: number }[] } | null>,
    fetch('/dados/comunidades.geojson').then((r) => (r.ok ? r.json() : null)).catch(() => null) as Promise<GeoJSON.FeatureCollection | null>,
    fetch('/dados/universalizacao.json').then((r) => (r.ok ? r.json() : null)).catch(() => null) as Promise<{ ano2: { meses: string[]; cronograma: Parameters<typeof resumirBacias>[1]; logradouros: Parameters<typeof resumirBacias>[2] } } | null>,
  ]);
  const meses2027 = dados?.ano2.meses ?? [];
  const bacias2027: Bacia2027[] = dados ? resumirBacias(meses2027, dados.ano2.cronograma, dados.ano2.logradouros) : [];
  const teto2027 = Math.max(1, ...bacias2027.flatMap((b) => b.porMes));
  const areasBairro = areas(geo.features), areasCom = areas(comunidadesFC?.features ?? []);
  const trechos: Trecho[] = [];
  for (const f of obra?.features ?? []) {
    const linhas = f.geometry.coordinates;
    const brutos = linhas.map(comp), soma = brutos.reduce((a, x) => a + x, 0) || 1;
    linhas.forEach((c, i) => {
      const meio = c[Math.floor(c.length / 2)];
      const com = achar(meio, areasCom);
      trechos.push({ c, sit: f.properties.situacao, bacia: f.properties.bacia, bairro: achar(meio, areasBairro)?.nome ?? null,
        com: com ? com.nome : undefined, m: (brutos[i] / soma) * f.properties.km * 1000 });
    });
  }

  const SITS = ['executado', 'andamento', 'previsto'] as const;
  const EXTRAS_PADRAO = ['rede', 'etes'];
  type Estado = { lugar: string; sits: Set<string>; extras: Set<string>; soCom: boolean };
  const u0 = new URLSearchParams(location.search);
  const est: Estado = {
    lugar: u0.get('mapa') ?? '',
    sits: new Set(u0.get('sit')?.split(',').filter((s) => (SITS as readonly string[]).includes(s)) ?? SITS),
    extras: new Set(u0.has('camadas') ? u0.get('camadas')!.split(',').filter((x) => EXTRAS_PADRAO.includes(x)) : EXTRAS_PADRAO),
    soCom: u0.get('com') === '1',
  };
  if (!est.sits.size) SITS.forEach((x) => est.sits.add(x));
  const quandoPronto = (fn: () => void) => (mapa.isStyleLoaded() ? fn() : mapa.once('load', fn));
  const partes = (v: string) => (v ? [v.slice(0, v.indexOf(':')), v.slice(v.indexOf(':') + 1)] : ['', '']);
  const noLugar = (t: Trecho) => {
    const [tipo, nome] = partes(est.lugar);
    if (tipo === 'bacia' && t.bacia !== nome) return false;
    if (tipo === 'bairro' && t.bairro !== nome) return false;
    if (tipo === 'comunidade' && t.com !== nome) return false;
    return !est.soCom || t.com !== undefined;
  };
  const kmDe = (sit: string) => trechos.filter((t) => t.sit === sit && noLugar(t)).reduce((a, t) => a + t.m, 0);
  const gravar = () => {
    const u = new URLSearchParams(location.search);
    for (const k of ['mapa', 'sit', 'camadas', 'com']) u.delete(k);
    if (est.lugar) u.set('mapa', est.lugar);
    if (est.sits.size < SITS.length) u.set('sit', SITS.filter((s) => est.sits.has(s)).join(','));
    const ex = [...est.extras].sort().join(',');
    if (ex !== [...EXTRAS_PADRAO].sort().join(',')) u.set('camadas', ex);
    if (est.soCom) u.set('com', '1');
    const qs = u.toString();
    history.replaceState(history.state, '', `${location.pathname}${qs ? `?${qs}` : ''}${location.hash}`);
  };

  const traco = (estilo: string) => `<svg width="28" height="14" aria-hidden="true">${estilo}</svg>`;
  const DESENHO: Record<string, string> = {
    executado: traco('<line x1="1" y1="7" x2="27" y2="7" style="stroke:var(--executado)" stroke-width="4" stroke-linecap="round"/>'),
    andamento: traco('<line x1="1" y1="7" x2="27" y2="7" style="stroke:var(--destaque)" stroke-width="3" stroke-linecap="round"/>'),
    previsto: traco('<line x1="1" y1="7" x2="27" y2="7" style="stroke:var(--previsto)" stroke-width="2" stroke-dasharray="5 4"/>'),
  };
  const NOME_SIT: Record<string, string> = { executado: 'Executado', andamento: 'Em andamento', previsto: 'Previsto' };
  // só o que é contexto liga e desliga; a obra fica sempre no mapa (a legenda só esconde uma situação)
  const EXTRAS: { id: string; nome: string; camadas: string[]; desenho: string }[] = [
    { id: 'rede', nome: 'Rede que já existia', camadas: ['rede'], desenho: traco('<line x1="1" y1="7" x2="27" y2="7" style="stroke:var(--rede-existente)" stroke-width="2" stroke-linecap="round"/>') },
    { id: 'etes', nome: 'Estações de tratamento', camadas: ['etes'], desenho: traco('<circle cx="14" cy="7" r="5.5" style="fill:var(--petroleo-ete);stroke:var(--papel)" stroke-width="2"/>') },
  ];
  const baciasKm = new Map<string, number>();
  for (const t of trechos) if (t.bacia) baciasKm.set(t.bacia, (baciasKm.get(t.bacia) ?? 0) + t.m);
  const bacias = [...baciasKm.entries()].sort((a, b) => b[1] - a[1]).map(([b]) => b);
  const nomesCom = [...new Set(areasCom.map((a) => a.nome).filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const nomesBairro = [...new Set(geo.features.map((f) => f.properties.nome))].sort((a, b) => a.localeCompare(b, 'pt-BR'));

  legenda.innerHTML = `<div class="legenda__folha-cab"><strong>Filtros do mapa</strong><button type="button" class="legenda__fechar">Ver o mapa</button></div>
    <label class="bacia-filtro"><span class="legenda__titulo">Ir para</span><span class="visualmente-oculto"> bacia, bairro ou comunidade</span>
      <select id="ir-para"><option value="">Toda a cidade</option>
        <optgroup label="Bacias">${bacias.map((b) => `<option value="bacia:${esc(b)}">Bacia ${esc(b)}</option>`).join('')}</optgroup>
        <optgroup label="Bairros">${nomesBairro.map((b) => `<option value="bairro:${esc(b)}">${esc(b)}</option>`).join('')}</optgroup>
        <optgroup label="Comunidades">${nomesCom.map((x) => `<option value="comunidade:${esc(x)}">${esc(x)}</option>`).join('')}</optgroup>
      </select>
    </label>
    <section class="ficha" id="ficha-bacia" aria-live="polite" hidden></section>
    <p class="legenda__titulo">Situação da obra <span class="legenda__onde" id="onde-km"></span></p>
    <ul class="legenda__itens situacao">${SITS.map((s) => `<li><button type="button" class="sit" data-sit="${s}" aria-pressed="true">${DESENHO[s]}<span>${NOME_SIT[s]}</span><strong data-km="${s}"></strong></button></li>`).join('')}</ul>
    <p class="secao__nota legenda__medido" id="medido"></p>
    <p class="legenda__titulo">Mostrar também</p>
    <ul class="legenda__itens extras">
      <li><button type="button" class="chave" data-so-com aria-pressed="false">${traco('<rect x="2" y="1.5" width="24" height="11" rx="2" style="fill:none;stroke:var(--comunidade)" stroke-width="1.6"/><line x1="6" y1="7" x2="22" y2="7" style="stroke:var(--executado)" stroke-width="3" stroke-linecap="round"/>')}<span>Só a obra em comunidades</span></button></li>
      ${EXTRAS.map((k) => `<li><button type="button" class="chave" data-camada="${k.id}" aria-pressed="false">${k.desenho}<span>${esc(k.nome)}</span></button></li>`).join('')}
    </ul>
    <ol class="com-ranking" id="com-ranking" hidden></ol>
    <p class="secao__nota">Bacias: divisão da concessionária. Comunidades: delimitação da Prefeitura (SIGeo).</p>`;

  const sel = legenda.querySelector<HTMLSelectElement>('#ir-para')!;
  if (![...sel.options].some((o) => o.value === est.lugar)) est.lugar = '';
  const vazio: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
  // um trecho por feição: o ponteiro sobre a linha mostra bacia, bairro, comunidade e extensão daquele trecho
  const fc = (ts: Trecho[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features: ts.map((t) => ({ type: 'Feature',
    properties: { situacao: t.sit, bacia: t.bacia, bairro: t.bairro, m: Math.round(t.m), ...(t.com === undefined ? {} : { com: t.com ?? '' }) },
    geometry: { type: 'LineString', coordinates: t.c } })) });
  quandoPronto(() => {
    mapa.addSource('obra-fora', { type: 'geojson', data: vazio });
    mapa.addLayer({ id: 'obra-fora', type: 'line', source: 'obra-fora', layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': c.tinta, 'line-opacity': 0.18, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.6, 16, 1.8] } }, 'obra-contorno');
    desenhar();
  });
  const onde = () => {
    const [tipo, nome] = partes(est.lugar);
    const lugar = tipo === 'bacia' ? `da bacia ${nome}` : tipo === 'bairro' ? `do bairro ${nome}` : tipo === 'comunidade' ? `na comunidade ${nome}` : '';
    if (tipo === 'comunidade') return lugar;
    if (est.soCom) return `em comunidades${lugar ? ` ${lugar}` : ''}`;
    return lugar ? lugar.replace(/^da /, 'na ').replace(/^do /, 'no ') : 'em toda a cidade';
  };
  function desenhar() {
    const vis = trechos.filter((t) => est.sits.has(t.sit));
    const filtrando = !!est.lugar || est.soCom;
    if (mapa.getSource('obra')) (mapa.getSource('obra') as maplibregl.GeoJSONSource).setData(fc(vis.filter(noLugar)));
    if (mapa.getSource('obra-fora')) (mapa.getSource('obra-fora') as maplibregl.GeoJSONSource).setData(filtrando ? fc(vis.filter((t) => !noLugar(t))) : vazio);
  }
  function aplicar(voar: boolean) {
    const [tipo, nome] = partes(est.lugar);
    sel.value = est.lugar;
    legenda.querySelectorAll<HTMLButtonElement>('button.sit').forEach((b) => b.setAttribute('aria-pressed', String(est.sits.has(b.dataset.sit!))));
    legenda.querySelectorAll<HTMLElement>('[data-km]').forEach((el) => { el.textContent = obra ? km(kmDe(el.dataset.km!)) : '–'; });
    legenda.querySelector('#onde-km')!.textContent = onde();
    // o traçado marca a situação depois da medição: dizer quanto já foi medido evita a leitura de que a obra "encolheu"
    const medido = !est.soCom && (tipo === '' ? painel?.executado.rede_m : tipo === 'bacia' ? painel?.por_bacia.find((b) => b.bacia === nome)?.rede_m : undefined);
    legenda.querySelector('#medido')!.textContent = !medido ? '' : tipo === 'bacia' ? 'O traçado é marcado depois da medição, por isso mostra menos.' : `Medido na obra: ${km(medido)}. O traçado é marcado depois, por isso mostra menos.`;
    fichaBacia(tipo === 'bacia' ? nome : '');
    const soCom = legenda.querySelector<HTMLButtonElement>('[data-so-com]')!;
    soCom.setAttribute('aria-pressed', String(est.soCom));
    // a camada de comunidades não tem botão próprio: aparece com o filtro de comunidades ou ao ir para uma comunidade
    const verCom = est.soCom || tipo === 'comunidade';
    for (const id of ['comunidades', 'comunidades-linha']) if (mapa.getLayer(id)) mapa.setLayoutProperty(id, 'visibility', verCom ? 'visible' : 'none');
    for (const k of EXTRAS) {
      const on = est.extras.has(k.id);
      legenda.querySelector(`[data-camada="${k.id}"]`)!.setAttribute('aria-pressed', String(on));
      for (const id of k.camadas) if (mapa.getLayer(id)) mapa.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
    }
    mapa.setFilter('bairro-destaque', ['==', ['get', 'nome'], tipo === 'bairro' ? nome : '']);
    mapa.setFilter('bairro-foco', ['==', ['get', 'nome'], tipo === 'bairro' ? nome : '']);
    mapa.setFilter('bairro-mascara', tipo === 'bairro' ? ['!=', ['get', 'nome'], nome] : ['==', ['get', 'nome'], '\u0000']);
    mapa.setPaintProperty('bairro-destaque', 'line-width', tipo === 'bairro' ? 3.2 : 2.2);
    mapa.setFilter('comunidade-destaque', ['==', ['get', 'nome'], tipo === 'comunidade' ? nome : '\u0000']);
    // ranking das comunidades: quanto da obra passa em cada uma, dentro do lugar escolhido
    const rk = legenda.querySelector<HTMLOListElement>('#com-ranking')!;
    rk.hidden = !est.soCom;
    if (est.soCom) {
      const por = new Map<string, { tot: number; exe: number }>();
      for (const t of trechos) if (t.com && est.sits.has(t.sit) && noLugar(t)) {
        const v = por.get(t.com) ?? { tot: 0, exe: 0 };
        v.tot += t.m; if (t.sit === 'executado') v.exe += t.m;
        por.set(t.com, v);
      }
      const lista = [...por.entries()].sort((a, b) => b[1].tot - a[1].tot);
      rk.innerHTML = lista.length ? lista.slice(0, 12).map(([n, v]) => `<li><button type="button" data-ir="comunidade:${esc(n)}"><span>${esc(n)}</span><span>${esc(km(v.tot))}${v.exe ? ` <small>(${esc(km(v.exe))} executados)</small>` : ''}</span></button></li>`).join('')
        + (lista.length > 12 ? `<li class="com-ranking__mais">e mais ${lista.length - 12} comunidades</li>` : '')
        : '<li class="com-ranking__mais">Nenhum trecho da obra nesta seleção passa por comunidade.</li>';
    }
    desenhar();
    contar();
    gravar();
    if (!voar) return;
    let pts: number[][] = [];
    if (tipo === 'bacia') pts = trechos.filter((t) => t.bacia === nome).flatMap((t) => t.c);
    if (tipo === 'bairro') pts = geo.features.filter((f) => f.properties.nome === nome).flatMap((f) => pontos(f.geometry));
    if (tipo === 'comunidade') pts = (comunidadesFC?.features ?? []).filter((f) => f.properties?.nome === nome).flatMap((f) => pontos(f.geometry));
    if (!tipo && est.soCom) pts = trechos.filter((t) => t.com !== undefined && est.sits.has(t.sit)).flatMap((t) => t.c);
    const bx = pts.length ? caixaDe(pts) : [o, s, l, n];
    mapa.fitBounds([[bx[0], bx[1]], [bx[2], bx[3]]], { padding: 50, maxZoom: 16, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1800 });
  }
  /** Ficha da bacia escolhida: o que já foi feito (painel) e o que vem em 2027 (cronograma). */
  function fichaBacia(nome: string) {
    const ficha = legenda.querySelector<HTMLElement>('#ficha-bacia')!;
    ficha.hidden = !nome;
    if (!nome) { ficha.replaceChildren(); return; }
    const k = chaveBacia(nome);
    const feito = painel?.por_bacia.find((b) => chaveBacia(b.bacia) === k);
    const vem = bacias2027.find((b) => chaveBacia(b.bacia) === k);
    const ruas = vem?.ruas ?? [];
    const exemplos = ruas.slice(0, 3);
    ficha.innerHTML = `<h3 class="ficha__titulo">Bacia ${esc(nome)}</h3>
      <dl class="ficha__linhas">
        <div><dt>Feito até agora</dt><dd>${feito ? `<strong>${esc(km(feito.rede_m))}</strong> de rede e ${esc(inteiro(feito.ligacoes))} ligações, medidos na obra` : 'Sem rede medida no painel'}</dd></div>
        <div><dt>Em 2027</dt><dd>${vem ? `<strong>${esc(km(vem.rede))}</strong> de rede e ${esc(inteiro(vem.ligacoes))} ligações, ${esc(periodo(vem.ativos))}${faixaMeses(meses2027, meses2027.map(() => 0), 1, true)}${faixaMeses(meses2027, vem.porMes, teto2027)}` : 'Sem obra no cronograma de 2027'}</dd></div>
        ${exemplos.length ? `<div><dt>Ruas previstas</dt><dd>${exemplos.map(esc).join(', ')}${ruas.length > 3 ? ` e mais ${ruas.length - 3}` : ''}. <a href="/numeros?lista=2027&amp;bacia=${encodeURIComponent(vem!.bacia)}#ruas">Ver todas</a></dd></div>` : ''}
      </dl>`;
  }
  // a home pode pedir um lugar (ex.: o calendário de 2027 leva à bacia)
  window.addEventListener('ir-para', (e) => {
    const pedido = (e as CustomEvent<string>).detail;
    const [tipo, nome] = partes(pedido);
    const opc = [...sel.options].find((o) => o.value === pedido || (tipo === 'bacia' && o.value.startsWith('bacia:') && chaveBacia(o.value.slice(6)) === chaveBacia(nome)));
    if (!opc) return;
    est.lugar = opc.value; aplicar(true); levarAoMapa();
    // no celular a ficha fica na folha de filtros: abre junto, com o mapa visível acima
    if (getComputedStyle(botaoFiltros).display !== 'none') folha(true);
  });
  // no celular os filtros abrem numa folha sobre o mapa; o botão mostra quantos estão ativos
  const botaoFiltros = document.createElement('button');
  botaoFiltros.type = 'button';
  botaoFiltros.className = 'filtros-botao';
  botaoFiltros.setAttribute('aria-expanded', 'false');
  tela.appendChild(botaoFiltros);
  function contar() {
    const n = (est.lugar ? 1 : 0) + (est.soCom ? 1 : 0) + (SITS.length - est.sits.size) + [...est.extras].filter((x) => !EXTRAS_PADRAO.includes(x)).length + EXTRAS_PADRAO.filter((x) => !est.extras.has(x)).length;
    botaoFiltros.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 6h16M7 12h10M10 18h4"/></svg>Filtros${n ? ` <span class="filtros-botao__n">${n}</span>` : ''}`;
    botaoFiltros.setAttribute('aria-label', n ? `Filtros do mapa, ${n} ativo${n > 1 ? 's' : ''}` : 'Filtros do mapa');
  }
  const abertura = legenda.closest('.abertura');
  const folha = (abrir: boolean) => {
    abertura?.classList.toggle('filtros-abertos', abrir);
    botaoFiltros.setAttribute('aria-expanded', String(abrir));
    if (abrir) { tela.scrollIntoView({ block: 'start', behavior: 'auto' }); legenda.querySelector<HTMLElement>('.legenda__fechar')?.focus(); }
    else botaoFiltros.focus();
  };
  botaoFiltros.addEventListener('click', () => folha(!abertura?.classList.contains('filtros-abertos')));
  legenda.querySelector('.legenda__fechar')!.addEventListener('click', () => folha(false));
  legenda.addEventListener('keydown', (e) => { if (e.key === 'Escape' && abertura?.classList.contains('filtros-abertos')) folha(false); });
  const naFolha = () => abertura?.classList.contains('filtros-abertos');

  sel.addEventListener('change', () => { est.lugar = sel.value; aplicar(true); if (!naFolha()) levarAoMapa(); });
  legenda.addEventListener('click', (e) => {
    const alvo = e.target as HTMLElement;
    const sit = alvo.closest<HTMLButtonElement>('button.sit');
    if (sit) {
      const s = sit.dataset.sit!;
      if (est.sits.has(s) && est.sits.size > 1) est.sits.delete(s); else est.sits.add(s);
      return aplicar(false);
    }
    const cam = alvo.closest<HTMLButtonElement>('button[data-camada]');
    if (cam) { const id = cam.dataset.camada!; if (est.extras.has(id)) est.extras.delete(id); else est.extras.add(id); return aplicar(false); }
    if (alvo.closest('button[data-so-com]')) { est.soCom = !est.soCom; return aplicar(true); }
    const ir = alvo.closest<HTMLButtonElement>('button[data-ir]');
    if (ir) { est.lugar = ir.dataset.ir!; aplicar(true); if (!naFolha()) levarAoMapa(); }
  });
  quandoPronto(() => aplicar(!!est.lugar || est.soCom));
  aplicarTexto();
  function aplicarTexto() { legenda.querySelectorAll<HTMLElement>('[data-km]').forEach((el) => { el.textContent = obra ? km(kmDe(el.dataset.km!)) : '–'; }); legenda.querySelector('#onde-km')!.textContent = onde(); contar(); }

  // entrada: a câmera chega à cidade e a obra aparece em camadas (previsto, andamento, executado)
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const ordem: [string, string, number][] = [
      ['rede', 'line-opacity', 200], ['obra-contorno', 'line-opacity', 700], ['obra-previsto', 'line-opacity', 700], ['obra-andamento', 'line-opacity', 1400],
      ['obra-executado', 'line-opacity', 1900], ['etes', 'circle-opacity', 2400],
    ];
    quandoPronto(() => {
      for (const [id, prop] of ordem) {
        mapa.setPaintProperty(id, `${prop}-transition` as 'line-opacity', { duration: 0, delay: 0 } as never);
        mapa.setPaintProperty(id, prop as 'line-opacity', 0);
        if (id === 'etes') mapa.setPaintProperty('etes', 'circle-stroke-opacity', 0);
      }
      // link com filtro: a câmera vai direto ao lugar escolhido, sem o voo de abertura
      if (!est.lugar && !est.soCom) {
        const fim = mapa.getCenter(), z = mapa.getZoom();
        mapa.jumpTo({ center: fim, zoom: z - 1.2, bearing: -18, pitch: 30 });
        mapa.easeTo({ center: fim, zoom: z, bearing: 0, pitch: 0, duration: 2600, easing: (x) => 1 - Math.pow(1 - x, 3) });
      }
      for (const [id, prop, atraso] of ordem) {
        setTimeout(() => {
          mapa.setPaintProperty(id, `${prop}-transition` as 'line-opacity', { duration: 900, delay: 0 } as never);
          mapa.setPaintProperty(id, prop as 'line-opacity', ({ 'obra-previsto': 0.95, rede: 0.8, 'obra-contorno': 0.85 } as Record<string, number>)[id] ?? 1);
          if (id === 'etes') mapa.setPaintProperty('etes', 'circle-stroke-opacity', 1);
        }, atraso);
      }
    });
  }

  // ---------------------------------------------------------------- o que está sob o ponteiro
  // Computador: uma dica segue o ponteiro (obra, estação, comunidade, rede antiga, rua, bairro).
  // Toque: o toque num trecho da obra abre o mesmo conteúdo num popup.
  const OBRA = ['obra-executado', 'obra-andamento', 'obra-previsto'];
  const visivel = (id: string) => !!mapa.getLayer(id) && mapa.getLayoutProperty(id, 'visibility') !== 'none';
  const sob = (pt: maplibregl.Point, ids: string[], folga = 5) => {
    const ok = ids.filter(visivel);
    return ok.length ? mapa.queryRenderedFeatures([[pt.x - folga, pt.y - folga], [pt.x + folga, pt.y + folga]], { layers: ok }) : [];
  };
  const metrosCurto = (v: number) => (v >= 1000 ? km(v) : `${inteiro(Math.max(10, Math.round(v / 10) * 10))} m`);
  const htmlTrecho = (p: Record<string, unknown>) => {
    const sit = String(p.situacao);
    const onde = [p.bairro && `Bairro ${p.bairro}`, p.bacia && `bacia ${p.bacia}`].filter(Boolean).join(', ');
    const com = p.com === undefined ? '' : `<small>Em comunidade${p.com ? `: ${esc(String(p.com))}` : ''}</small>`;
    return `<strong><span class="popup__marca${sit === 'executado' ? ' popup__marca--feito' : ` popup__marca--${sit}`}"></span>${esc(NOME_SIT[sit] ?? sit)}</strong>`
      + `${p.m ? `Trecho de ${esc(metrosCurto(Number(p.m)))}` : ''}${onde ? `<small>${esc(onde)}</small>` : ''}${com}`;
  };
  const htmlEm = (pt: maplibregl.Point): string | null => {
    const e = sob(pt, ['etes'], 8)[0];
    if (e) { const p = e.properties as PropsEte; return `<strong>${esc(p.nome)}</strong>Estação de tratamento${p.capacidade ? `<small>Capacidade: ${esc(p.capacidade)}</small>` : ''}`; }
    const t = sob(pt, OBRA)[0];
    if (t) return htmlTrecho(t.properties);
    const cm = sob(pt, ['comunidades'], 0)[0];
    if (cm) return `<strong>${esc((cm.properties.nome as string) || 'Comunidade sem nome no cadastro')}</strong>Comunidade<small>Delimitação da Prefeitura (SIGeo)</small>`;
    if (sob(pt, ['rede'], 3).length) return '<strong>Rede que já existia</strong><small>Cadastro da concessionária anterior à universalização</small>';
    const b = sob(pt, ['bairros'], 0)[0];
    const rua = sob(pt, ['ruas-principal', 'ruas-coletora', 'ruas-local'], 3).find((f) => f.properties.n);
    if (!b) return null;
    const pb = parse(b.properties);
    const ruaTxt = rua && mapa.getZoom() >= 13.5 ? `<small>${esc(String(rua.properties.n))}</small>` : '';
    return pb.rede_m > 0
      ? `<strong>${esc(pb.nome)}</strong>${esc(metros(pb.rede_m))} de rede no primeiro ano${ruaTxt}<small>Clique para ver as ruas</small>`
      : `<strong>${esc(pb.nome)}</strong>Sem rede nova no primeiro ano${ruaTxt}`;
  };
  const dica = document.createElement('div');
  dica.className = 'dica-mapa';
  dica.setAttribute('aria-hidden', 'true');
  tela.appendChild(dica);
  const esconder = () => dica.classList.remove('visivel');
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    let quadro = 0;
    let arrastando = false;
    mapa.on('dragstart', () => { arrastando = true; esconder(); });
    mapa.on('dragend', () => { arrastando = false; });
    mapa.on('zoomstart', esconder);
    mapa.on('mousemove', (e) => {
      if (arrastando) return;
      cancelAnimationFrame(quadro);
      quadro = requestAnimationFrame(() => {
        const html = tela.querySelector('.maplibregl-popup') ? null : htmlEm(e.point);
        mapa.getCanvas().style.cursor = html && !/Sem rede nova|Rede que já existia/.test(html) ? 'pointer' : '';
        if (!html) return esconder();
        if (dica.innerHTML !== html) dica.innerHTML = html;
        const w = dica.offsetWidth, h = dica.offsetHeight;
        const x = e.point.x + 16 + w > tela.clientWidth ? e.point.x - 16 - w : e.point.x + 16;
        const y = Math.max(8, Math.min(e.point.y - h - 12, tela.clientHeight - h - 8));
        dica.style.left = `${Math.max(8, x)}px`;
        dica.style.top = `${y < 8 ? e.point.y + 16 : y}px`;
        dica.classList.add('visivel');
      });
    });
    mapa.getCanvas().addEventListener('mouseleave', () => { cancelAnimationFrame(quadro); esconder(); });
    popup.on('open', esconder);
  }
  // clique (ou toque) num trecho: o mesmo conteúdo, num popup, com o caminho para as ruas do bairro
  mapa.on('click', (e) => {
    if (sob(e.point, ['etes'], 8).length) return;
    const t = sob(e.point, OBRA, 8)[0];
    if (!t) return;
    const p = t.properties as Record<string, unknown>;
    const b = p.bairro ? geo.features.find((f) => f.properties.nome === p.bairro) : undefined;
    const botao = b && b.properties.rede_m > 0 ? `<button type="button" data-bairro="${esc(b.properties.nome)}">Ver as ruas de ${esc(b.properties.nome)}</button>` : '';
    setTimeout(() => popup.setLngLat(e.lngLat).setHTML(`<div class="popup">${htmlTrecho(p)}${botao}</div>`).addTo(mapa), 0);
  });

  // ranking clicável: o mesmo dado do mapa, acessível por teclado e leitor de tela
  ranking?.replaceChildren();
  for (const f of ranking ? comRede : []) {
    const p = f.properties;
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-pressed', 'false');
    b.innerHTML = `<span>${esc(p.nome)}</span><span>${esc(km(p.rede_m, 2))}</span><span class="barra" style="width:${(p.rede_m / max) * 100}%"></span>`;
    b.addEventListener('click', () => selecionar(p, true));
    botoes.set(p.nome, b);
    li.appendChild(b);
    ranking!.appendChild(li);
  }

  // dados do GeoJSON chegam com 'centro' serializado quando vêm do evento do mapa
  function parse(props: Record<string, unknown> | null): PropsBairro {
    const p = { ...(props ?? {}) } as Record<string, unknown>;
    if (typeof p.centro === 'string') p.centro = JSON.parse(p.centro);
    return p as unknown as PropsBairro;
  }
  return mapa;
}

/** Quanto da obra passa a até 500 m de um ponto, por situação. Conta o comprimento dos trechos cujo meio está no raio. */
export function resumoPerto(aqui: [number, number], obra: GeoJSON.FeatureCollection<GeoJSON.MultiLineString, { situacao: string; km: number }> | null, raio = 500) {
  const R = 6371000, rad = Math.PI / 180, kx = Math.cos(aqui[1] * rad);
  const dist = (a: number[], b: number[]) => R * rad * Math.hypot((a[0] - b[0]) * kx, a[1] - b[1]);
  const soma: Record<string, number> = { executado: 0, andamento: 0, previsto: 0 };
  for (const f of obra?.features ?? []) {
    for (const linha of f.geometry.coordinates) {
      for (let i = 1; i < linha.length; i++) {
        const meio = [(linha[i - 1][0] + linha[i][0]) / 2, (linha[i - 1][1] + linha[i][1]) / 2];
        if (dist(meio, aqui) <= raio) soma[f.properties.situacao] = (soma[f.properties.situacao] ?? 0) + dist(linha[i - 1], linha[i]);
      }
    }
  }
  const m = (v: number) => (v >= 1000 ? km(v) : `${inteiro(Math.round(v / 10) * 10)} m`);
  const partes = [
    soma.executado >= 10 && `<li><span class="popup__marca popup__marca--feito"></span>${esc(m(soma.executado))} de rede executada</li>`,
    soma.andamento >= 10 && `<li><span class="popup__marca popup__marca--andamento"></span>${esc(m(soma.andamento))} em andamento</li>`,
    soma.previsto >= 10 && `<li><span class="popup__marca popup__marca--previsto"></span>${esc(m(soma.previsto))} prevista</li>`,
  ].filter(Boolean);
  return partes.length
    ? `<strong>A até ${raio} m de você</strong><ul class="popup__lista">${partes.join('')}</ul><span class="popup__nota">Traçado do projeto no painel da concessionária.</span>`
    : `<strong>Nenhuma obra da universalização a até ${raio} m</strong>Afaste o mapa para ver as obras mais próximas. As linhas cinza são a rede que já existia.`;
}
