import maplibregl, { type Map as Mapa } from 'maplibre-gl';
import { esc, inteiro, km, metros, semAcento } from './formato';

type PropsBairro = { nome: string; regiao: string; rede_m: number; ligacoes: number; logradouros: number; centro: [number, number] };
type FC = GeoJSON.FeatureCollection<GeoJSON.Geometry, PropsBairro>;

/** Cores do mapa lidas dos tokens do CSS, para seguir o modo claro ou escuro. */
function cores(base: Element = document.documentElement) {
  const css = getComputedStyle(base);
  const v = (n: string) => css.getPropertyValue(n).trim();
  return {
    agua: v('--agua'), bairro: v('--bairro'), bairroSem: v('--bairro-sem'), linha: v('--bairro-linha'),
    destaque: v('--destaque'), executado: v('--executado'), previsto: v('--previsto'), papel: v('--papel'), tinta: v('--tinta'), tinta2: v('--tinta-2'),
    rede: v('--rede-existente'), ete: v('--petroleo-ete'),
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
  tela.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  mapa.fitBounds([[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]], { padding: { top: 60, left: 40, right: 40, bottom: 170 }, maxZoom: 16.5, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 2200 });
  // o cartão da rua vai junto para o mapa, com o caminho de volta à lista
  tela.querySelector('.rua-card')?.remove();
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

  const mapa: Mapa = new maplibregl.Map({
    container: tela,
    bounds: [[o, s], [l, n]],
    fitBoundsOptions: { padding: 24 },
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
        // comunidades (SIGeo, Urbanismo): mancha clara, desligada no início; liga pela legenda
        { id: 'comunidades', type: 'fill', source: 'comunidades', layout: { visibility: 'none' }, paint: { 'fill-color': c.tinta, 'fill-opacity': 0.26 } },
        { id: 'comunidades-linha', type: 'line', source: 'comunidades', layout: { visibility: 'none' }, paint: { 'line-color': c.tinta, 'line-opacity': 0.9, 'line-width': 1.2 } },
        // rede existente (cadastro anterior à universalização): contexto, abaixo de tudo o que é novo
        { id: 'rede', type: 'line', source: 'rede', layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': c.rede, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.5, 13, 1.2, 16, 2.4] } },
        { id: 'bairro-foco', type: 'fill', source: 'bairros', filter: ['==', ['get', 'nome'], ''], paint: { 'fill-color': c.tinta, 'fill-opacity': 0.14 } },
        { id: 'comunidade-destaque', type: 'line', source: 'comunidades', filter: ['==', ['get', 'nome'], '\u0000'], paint: { 'line-color': c.tinta, 'line-width': 3.2 } },
        { id: 'bairro-destaque', type: 'line', source: 'bairros', filter: ['==', ['get', 'nome'], ''], paint: { 'line-color': c.destaque, 'line-width': 2.2 } },
        // traçado do projeto da universalização (painel da concessionária): previsto tracejado, executado cheio
        { id: 'obra-previsto', type: 'line', source: 'obra', filter: ['==', ['get', 'situacao'], 'previsto'], layout: { 'line-cap': 'butt', 'line-join': 'round' },
          paint: { 'line-color': c.previsto, 'line-opacity': 0.95, 'line-dasharray': [2, 1.5], 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1, 13, 1.8, 16, 3.2] } },
        { id: 'obra-andamento', type: 'line', source: 'obra', filter: ['==', ['get', 'situacao'], 'andamento'], layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': c.destaque, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 1.8, 13, 3, 16, 5] } },
        { id: 'obra-executado', type: 'line', source: 'obra', filter: ['==', ['get', 'situacao'], 'executado'], layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': c.executado, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2.6, 13, 4, 16, 7] } },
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
  mapa.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  // "Perto de mim": a localização fica só no aparelho; nada é enviado a servidor
  const geo_ = new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true, timeout: 15000 }, fitBoundsOptions: { maxZoom: 15.5 }, showAccuracyCircle: false });
  mapa.addControl(geo_, 'top-right');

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
      paint: { 'line-color': k.tinta, 'line-opacity': ['interpolate', ['linear'], ['zoom'], 11.5, 0.08, 14, 0.22], 'line-width': largura(0.3, 1.2, 6) } }, 'bairros-linha');
    mapa.addLayer({ id: 'ruas-coletora', type: 'line', source: 'ruas', filter: ['==', ['get', 'c'], 'coletora'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': k.tinta, 'line-opacity': 0.3, 'line-width': largura(0.6, 2, 9) } }, 'bairros-linha');
    mapa.addLayer({ id: 'ruas-principal', type: 'line', source: 'ruas', filter: ['==', ['get', 'c'], 'principal'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': k.tinta, 'line-opacity': 0.42, 'line-width': largura(1, 3, 12) } }, 'bairros-linha');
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

  // legenda que também é o filtro: bacia de esgotamento e camadas que ligam e desligam
  const baciasKm = new Map<string, number>();
  for (const f of obra?.features ?? []) if (f.properties.bacia) baciasKm.set(f.properties.bacia, (baciasKm.get(f.properties.bacia) ?? 0) + f.properties.km);
  const bacias = [...baciasKm.entries()].sort((a, b) => b[1] - a[1]).map(([b]) => b);
  let baciaAtual = '';
  const kmDe = (sit: string) => (obra?.features ?? []).filter((x) => x.properties.situacao === sit && (!baciaAtual || x.properties.bacia === baciaAtual)).reduce((a, x) => a + x.properties.km, 0) * 1000;
  const traco = (estilo: string) => `<svg width="28" height="14" aria-hidden="true">${estilo}</svg>`;
  const SITUACOES = [
    { id: 'executado', nome: 'Executado', desenho: traco('<line x1="1" y1="7" x2="27" y2="7" style="stroke:var(--executado)" stroke-width="4" stroke-linecap="round"/>') },
    { id: 'andamento', nome: 'Em andamento', desenho: traco('<line x1="1" y1="7" x2="27" y2="7" style="stroke:var(--destaque)" stroke-width="3" stroke-linecap="round"/>') },
    { id: 'previsto', nome: 'Previsto', desenho: traco('<line x1="1" y1="7" x2="27" y2="7" style="stroke:var(--previsto)" stroke-width="2" stroke-dasharray="5 4"/>') },
  ];
  // só o que é contexto liga e desliga; a obra fica sempre no mapa
  const EXTRAS: { id: string; nome: string; camadas: string[]; ligada: boolean; desenho: string }[] = [
    { id: 'rede', nome: 'Rede que já existia', camadas: ['rede'], ligada: true, desenho: traco('<line x1="1" y1="7" x2="27" y2="7" style="stroke:var(--rede-existente)" stroke-width="2" stroke-linecap="round"/>') },
    { id: 'etes', nome: 'Estações de tratamento', camadas: ['etes'], ligada: true, desenho: traco('<circle cx="14" cy="7" r="5.5" style="fill:var(--petroleo-ete);stroke:var(--papel)" stroke-width="2"/>') },
    { id: 'comunidades', nome: 'Comunidades', camadas: ['comunidades', 'comunidades-linha'], ligada: false, desenho: traco('<rect x="2" y="1.5" width="24" height="11" rx="2" style="fill:var(--tinta);stroke:var(--tinta)" fill-opacity=".28" stroke-width="1.2"/>') },
  ];
  const kmTxt = (b: string) => km((obra?.features ?? []).filter((f) => f.properties.bacia === b).reduce((a, f) => a + f.properties.km, 0) * 1000);
  legenda.innerHTML = `<label class="bacia-filtro"><span class="legenda__titulo">Ir para</span><span class="visualmente-oculto"> bacia, bairro ou comunidade</span>
        <select id="ir-para"><option value="">Toda a cidade</option>
          <optgroup label="Bacias">${bacias.map((b) => `<option value="bacia:${esc(b)}">Bacia ${esc(b)} (${esc(kmTxt(b))})</option>`).join('')}</optgroup>
          <optgroup label="Bairros">${[...new Set(geo.features.map((f) => String(f.properties?.nome ?? '')).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')).map((b) => `<option value="bairro:${esc(b)}">${esc(b)}</option>`).join('')}</optgroup>
          <optgroup label="Comunidades" id="ir-comunidades"></optgroup>
        </select>
      </label>
    <p class="legenda__titulo">Situação da obra <span class="legenda__onde" id="onde-km">em toda a cidade</span></p>
    <ul class="legenda__itens situacao">${SITUACOES.map((k) => `<li>${k.desenho}<span>${esc(k.nome)}</span><strong data-km="${k.id}"></strong></li>`).join('')}</ul>
    <p class="legenda__titulo">Mostrar também</p>
    <ul class="legenda__itens extras">${EXTRAS.map((k) => `<li><label>${k.desenho}<span>${esc(k.nome)}</span><input type="checkbox" role="switch" data-camada="${k.id}" ${k.ligada ? 'checked' : ''} /></label></li>`).join('')}</ul>
    <p class="secao__nota">A situação de cada trecho é a marcada pela concessionária no projeto do painel e costuma vir atrás da medição da obra. Bacias: divisão da concessionária. Comunidades: delimitação da Prefeitura (SIGeo).</p>`;
  const escreverKm = () => legenda.querySelectorAll<HTMLElement>('[data-km]').forEach((el) => { el.textContent = obra ? km(kmDe(el.dataset.km!)) : '–'; });
  escreverKm();
  legenda.querySelectorAll<HTMLInputElement>('input[data-camada]').forEach((ch) => ch.addEventListener('change', () => {
    const k = EXTRAS.find((x) => x.id === ch.dataset.camada)!;
    for (const id of k.camadas) if (mapa.getLayer(id)) mapa.setLayoutProperty(id, 'visibility', ch.checked ? 'visible' : 'none');
  }));
  const devagar = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1800);
  const caixa = (pts: number[][]): [[number, number], [number, number]] => {
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    return [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]];
  };
  const pontos = (g: GeoJSON.Geometry): number[][] => {
    const out: number[][] = [];
    const varre = (c: unknown): void => { if (typeof (c as number[])[0] === 'number') out.push(c as number[]); else (c as unknown[]).forEach(varre); };
    if ('coordinates' in g) varre(g.coordinates);
    return out;
  };
  const filtrar = (b: string) => {
    baciaAtual = b;
    for (const sit of ['previsto', 'andamento', 'executado']) {
      mapa.setFilter(`obra-${sit}`, b ? ['all', ['==', ['get', 'situacao'], sit], ['==', ['get', 'bacia'], b]] : ['==', ['get', 'situacao'], sit]);
    }
    escreverKm();
  };
  // comunidades: a lista do "Ir para" vem do próprio arquivo da camada (o navegador já o tem em cache)
  let comunidades: GeoJSON.FeatureCollection | null = null;
  fetch('/dados/comunidades.geojson').then((r) => (r.ok ? r.json() : null)).then((fc: GeoJSON.FeatureCollection | null) => {
    if (!fc) return;
    comunidades = fc;
    const nomes = [...new Set(fc.features.map((f) => f.properties?.nome as string | null).filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    legenda.querySelector('#ir-comunidades')!.innerHTML = nomes.map((x) => `<option value="comunidade:${esc(x)}">${esc(x)}</option>`).join('');
  }).catch(() => {});
  const irPara = (valor: string) => {
    const [tipo, nome] = valor ? [valor.slice(0, valor.indexOf(':')), valor.slice(valor.indexOf(':') + 1)] : ['', ''];
    filtrar(tipo === 'bacia' ? nome : '');
    legenda.querySelector('#onde-km')!.textContent = tipo === 'bacia' ? `na bacia ${nome}` : 'em toda a cidade';
    mapa.setFilter('bairro-destaque', ['==', ['get', 'nome'], tipo === 'bairro' ? nome : '']);
    mapa.setFilter('bairro-foco', ['==', ['get', 'nome'], tipo === 'bairro' ? nome : '']);
    mapa.setPaintProperty('bairro-destaque', 'line-width', tipo === 'bairro' ? 3.2 : 2.2);
    mapa.setFilter('comunidade-destaque', ['==', ['get', 'nome'], tipo === 'comunidade' ? nome : '\u0000']);
    let pts: number[][] = [];
    if (tipo === 'bacia') pts = (obra?.features ?? []).filter((f) => f.properties.bacia === nome).flatMap((f) => f.geometry.coordinates.flat());
    if (tipo === 'bairro') pts = geo.features.filter((f) => f.properties?.nome === nome).flatMap((f) => pontos(f.geometry));
    if (tipo === 'comunidade') {
      pts = (comunidades?.features ?? []).filter((f) => f.properties?.nome === nome).flatMap((f) => pontos(f.geometry));
      const ch = legenda.querySelector<HTMLInputElement>('input[data-camada="comunidades"]')!;
      if (!ch.checked) { ch.checked = true; ch.dispatchEvent(new Event('change')); }
    }
    mapa.fitBounds(pts.length ? caixa(pts) : [[o, s], [l, n]], { padding: 50, maxZoom: 16, duration: devagar() });
    levarAoMapa();
  };
  legenda.querySelector<HTMLSelectElement>('#ir-para')!.addEventListener('change', (e) => irPara((e.target as HTMLSelectElement).value));

  // entrada: a câmera chega à cidade e a obra aparece em camadas (previsto, andamento, executado)
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const ordem: [string, string, number][] = [
      ['rede', 'line-opacity', 200], ['obra-previsto', 'line-opacity', 700], ['obra-andamento', 'line-opacity', 1400],
      ['obra-executado', 'line-opacity', 1900], ['etes', 'circle-opacity', 2400],
    ];
    mapa.once('load', () => {
      for (const [id, prop] of ordem) {
        mapa.setPaintProperty(id, `${prop}-transition` as 'line-opacity', { duration: 0, delay: 0 } as never);
        mapa.setPaintProperty(id, prop as 'line-opacity', 0);
        if (id === 'etes') mapa.setPaintProperty('etes', 'circle-stroke-opacity', 0);
      }
      const fim = mapa.getCenter(), z = mapa.getZoom();
      mapa.jumpTo({ center: fim, zoom: z - 1.2, bearing: -18, pitch: 30 });
      mapa.easeTo({ center: fim, zoom: z, bearing: 0, pitch: 0, duration: 2600, easing: (x) => 1 - Math.pow(1 - x, 3) });
      for (const [id, prop, atraso] of ordem) {
        setTimeout(() => {
          mapa.setPaintProperty(id, `${prop}-transition` as 'line-opacity', { duration: 900, delay: 0 } as never);
          mapa.setPaintProperty(id, prop as 'line-opacity', id === 'obra-previsto' ? 0.95 : 1);
          if (id === 'etes') mapa.setPaintProperty('etes', 'circle-stroke-opacity', 1);
        }, atraso);
      }
    });
  }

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
