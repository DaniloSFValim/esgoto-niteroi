import maplibregl, { type Map as Mapa } from 'maplibre-gl';
import { esc, inteiro, km, metros } from './formato';

type PropsBairro = { nome: string; regiao: string; rede_m: number; ligacoes: number; logradouros: number; centro: [number, number] };
type FC = GeoJSON.FeatureCollection<GeoJSON.Geometry, PropsBairro>;

const RAIO_MAX = 30; // px do maior círculo

/** Círculo proporcional à ÁREA: raio ∝ √valor (metros de rede são quantidade, não taxa, então não é coroplético). */
const raio = (v: number, max: number, f = 1) => Math.sqrt(v / max) * RAIO_MAX * f;
/** Mesmo fator do estilo (circle-radius): 0,55 no zoom 10, 1 no 11,5, 2 no 14. */
const fator = (z: number) => (z <= 10 ? 0.55 : z <= 11.5 ? 0.55 + ((z - 10) / 1.5) * 0.45 : z <= 14 ? 1 + ((z - 11.5) / 2.5) : 2);

/** Cores do mapa lidas dos tokens do CSS, para seguir o modo claro ou escuro. */
function cores() {
  const css = getComputedStyle(document.documentElement);
  const v = (n: string) => css.getPropertyValue(n).trim();
  return {
    agua: v('--agua'), bairro: v('--bairro'), bairroSem: v('--bairro-sem'), linha: v('--bairro-linha'),
    destaque: v('--destaque'), executado: v('--executado'), papel: v('--papel'), tinta2: v('--tinta-2'),
    rede: v('--rede-existente'), ete: v('--petroleo-ete'),
  };
}

type PropsEte = { nome: string; capacidade: string | null; bairro: string; atende: string | null; tratamento: string | null };

export async function montarMapa(tela: HTMLElement, legenda: HTMLElement, ranking: HTMLElement, listaEtes?: HTMLElement) {
  const c = cores();
  const geo: FC = await fetch('/dados/bairros.geojson').then((r) => r.json());
  const comRede = geo.features.filter((f) => f.properties.rede_m > 0).sort((a, b) => b.properties.rede_m - a.properties.rede_m);
  const max = comRede[0].properties.rede_m;

  const pontos: GeoJSON.FeatureCollection<GeoJSON.Point, PropsBairro> = {
    type: 'FeatureCollection',
    features: comRede.map((f) => ({ type: 'Feature', properties: f.properties, geometry: { type: 'Point', coordinates: f.properties.centro } })),
  };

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
    attributionControl: { compact: true, customAttribution: 'Limites de bairros: Prefeitura de Niterói. Rede existente e ETEs: Águas de Niterói' },
    cooperativeGestures: true,
    locale: {
      'CooperativeGesturesHandler.WindowsHelpText': 'Use Ctrl + rolagem para aproximar o mapa',
      'CooperativeGesturesHandler.MacHelpText': 'Use ⌘ + rolagem para aproximar o mapa',
      'CooperativeGesturesHandler.MobileHelpText': 'Use dois dedos para mover o mapa',
      'NavigationControl.ZoomIn': 'Aproximar',
      'NavigationControl.ZoomOut': 'Afastar',
      'NavigationControl.ResetBearing': 'Voltar ao norte',
    },
    style: {
      version: 8,
      glyphs: '/mapa/fontes/{fontstack}/{range}.pbf',
      sources: {
        bairros: { type: 'geojson', data: geo },
        pontos: { type: 'geojson', data: pontos },
        rotulos: { type: 'geojson', data: rotulos },
        rede: { type: 'geojson', data: '/dados/rede-esgoto-existente.geojson' },
        etes: { type: 'geojson', data: '/dados/etes.geojson' },
      },
      layers: [
        { id: 'agua', type: 'background', paint: { 'background-color': c.agua } },
        { id: 'bairros', type: 'fill', source: 'bairros', paint: { 'fill-color': ['case', ['>', ['get', 'rede_m'], 0], c.bairro, c.bairroSem] } },
        { id: 'bairros-linha', type: 'line', source: 'bairros', paint: { 'line-color': c.linha, 'line-width': 0.8 } },
        // rede existente (cadastro anterior à universalização): contexto, abaixo de tudo o que é novo
        { id: 'rede', type: 'line', source: 'rede', layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': c.rede, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.5, 13, 1.2, 16, 2.4] } },
        { id: 'bairro-destaque', type: 'line', source: 'bairros', filter: ['==', ['get', 'nome'], ''], paint: { 'line-color': c.destaque, 'line-width': 2.2 } },
        {
          id: 'circulos', type: 'circle', source: 'pontos',
          paint: {
            // o raio cresce com o zoom; a proporção entre bairros não muda
            'circle-radius': ['interpolate', ['linear'], ['zoom'],
              10, ['*', ['sqrt', ['/', ['get', 'rede_m'], max]], RAIO_MAX * 0.55],
              11.5, ['*', ['sqrt', ['/', ['get', 'rede_m'], max]], RAIO_MAX],
              14, ['*', ['sqrt', ['/', ['get', 'rede_m'], max]], RAIO_MAX * 2]],
            'circle-color': c.executado, 'circle-opacity': 0.82,
            'circle-stroke-color': c.papel, 'circle-stroke-width': 2,
          },
        },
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
            'text-color': ['case', ['>', ['get', 'rede_m'], 1500], '#ffffff', c.tinta2],
            'text-halo-color': ['case', ['>', ['get', 'rede_m'], 1500], '#00574f', c.papel],
            'text-halo-width': 1.2,
          },
        },
      ],
    },
  });
  // troca de modo claro/escuro com a página aberta
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    const n = cores();
    mapa.setPaintProperty('agua', 'background-color', n.agua);
    mapa.setPaintProperty('bairros', 'fill-color', ['case', ['>', ['get', 'rede_m'], 0], n.bairro, n.bairroSem]);
    mapa.setPaintProperty('bairros-linha', 'line-color', n.linha);
    mapa.setPaintProperty('bairro-destaque', 'line-color', n.destaque);
    mapa.setPaintProperty('rede', 'line-color', n.rede);
    mapa.setPaintProperty('etes', 'circle-color', n.ete);
    mapa.setPaintProperty('etes', 'circle-stroke-color', n.papel);
    mapa.setPaintProperty('circulos', 'circle-color', n.executado);
    mapa.setPaintProperty('circulos', 'circle-stroke-color', n.papel);
    mapa.setPaintProperty('nomes', 'text-color', ['case', ['>', ['get', 'rede_m'], 1500], '#ffffff', n.tinta2]);
    mapa.setPaintProperty('nomes', 'text-halo-color', ['case', ['>', ['get', 'rede_m'], 1500], '#00574f', n.papel]);
  });
  mapa.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

  const popup = new maplibregl.Popup({ closeButton: true, maxWidth: '260px' });
  const conteudo = (p: PropsBairro) =>
    `<div class="popup"><strong>${esc(p.nome)}</strong>${esc(metros(p.rede_m))} de rede<br>${esc(inteiro(p.ligacoes))} ligações · ${esc(p.logradouros)} ${p.logradouros === 1 ? 'logradouro' : 'logradouros'}<br><button type="button" data-bairro="${esc(p.nome)}">Ver as ruas deste bairro</button></div>`;

  const botoes = new Map<string, HTMLButtonElement>();
  const selecionar = (p: PropsBairro, voar: boolean) => {
    mapa.setFilter('bairro-destaque', ['==', ['get', 'nome'], p.nome]);
    popup.setLngLat(p.centro).setHTML(conteudo(p)).addTo(mapa);
    if (voar) mapa.easeTo({ center: p.centro, zoom: Math.max(mapa.getZoom(), 12.5) });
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

  mapa.on('click', 'circulos', (e) => {
    if (mapa.queryRenderedFeatures(e.point, { layers: ['etes'] }).length) return;
    selecionar(parse(e.features![0].properties), false);
  });
  mapa.on('click', 'bairros', (e) => {
    if (mapa.queryRenderedFeatures(e.point, { layers: ['circulos', 'etes'] }).length) return;
    const p = parse(e.features![0].properties);
    if (p.rede_m > 0) selecionar(p, false);
  });
  for (const camada of ['circulos', 'etes']) {
    mapa.on('mouseenter', camada, () => { mapa.getCanvas().style.cursor = 'pointer'; });
    mapa.on('mouseleave', camada, () => { mapa.getCanvas().style.cursor = ''; });
  }

  // estações de tratamento: popup no mapa e lista ao lado (teclado e leitor de tela)
  const conteudoEte = (p: PropsEte) => `<div class="popup"><strong>${esc(p.nome)}</strong>${p.capacidade ? `Capacidade: ${esc(p.capacidade)}<br>` : ''}${p.atende ? `Atende: ${esc(p.atende)}<br>` : ''}${p.tratamento ? `<span class="popup__nota">${esc(p.tratamento)}</span>` : ''}</div>`;
  const abrirEte = (p: PropsEte, lnglat: [number, number], voar: boolean) => {
    mapa.setFilter('bairro-destaque', ['==', ['get', 'nome'], '']);
    botoes.forEach((b) => b.setAttribute('aria-pressed', 'false'));
    popup.setLngLat(lnglat).setHTML(conteudoEte(p)).addTo(mapa);
    if (voar) mapa.easeTo({ center: lnglat, zoom: Math.max(mapa.getZoom(), 12.5) });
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

  // legenda: três círculos de referência aninhados, redesenhada no zoom para valer sempre
  const refs = [500, 2000, 5000].filter((v) => v <= max * 1.05);
  const desenharLegenda = () => {
    const f = fator(mapa.getZoom());
    const rMax = raio(refs.at(-1)!, max, f);
    const lh = Math.max(rMax * 2, 40) + 18;
    legenda.innerHTML = `<p style="margin:0 0 .4rem;font-weight:650">Rede instalada no bairro</p>
      <svg width="${rMax * 2 + 90}" height="${lh}" role="img" aria-label="Legenda: círculos de ${refs.map((v) => metros(v)).join(', ')}">
      ${(() => {
        let yAnt = -Infinity;
        return refs.slice().reverse().map((v) => {
          const r = raio(v, max, f), cy = lh - 2 - r, topo = cy - r;
          const ly = Math.max(topo, yAnt + 15);
          yAnt = ly;
          return `<circle cx="${rMax + 2}" cy="${cy}" r="${r}" fill="none" style="stroke:var(--tinta-2)"/>
            <polyline points="${rMax + 2},${topo} ${rMax * 2 + 8},${topo} ${rMax * 2 + 14},${ly}" fill="none" style="stroke:var(--tinta-2)" stroke-dasharray="2 2"/>
            <text x="${rMax * 2 + 18}" y="${ly + 4}" font-size="12" style="fill:var(--tinta-2)">${metros(v)}</text>`;
        }).join('');
      })()}</svg>
      <p class="secao__nota">A área do círculo é proporcional aos metros de rede. Bairros em cinza mais escuro não tiveram rede informada.</p>
      <ul class="legenda__itens">
        <li><svg width="28" height="12" aria-hidden="true"><line x1="1" y1="6" x2="27" y2="6" style="stroke:var(--rede-existente)" stroke-width="2" stroke-linecap="round"/></svg>Rede que já existia antes da universalização (cadastro da concessionária)</li>
        <li><svg width="28" height="16" aria-hidden="true"><circle cx="14" cy="8" r="6" style="fill:var(--petroleo-ete);stroke:var(--papel)" stroke-width="2"/></svg>Estação de tratamento de esgoto (ETE)</li>
      </ul>`;
  };
  desenharLegenda();
  mapa.on('zoomend', desenharLegenda);

  // ranking clicável: o mesmo dado do mapa, acessível por teclado e leitor de tela
  ranking.replaceChildren();
  for (const f of comRede) {
    const p = f.properties;
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-pressed', 'false');
    b.innerHTML = `<span>${esc(p.nome)}</span><span>${esc(km(p.rede_m, 2))}</span><span class="barra" style="width:${(p.rede_m / max) * 100}%"></span>`;
    b.addEventListener('click', () => selecionar(p, true));
    botoes.set(p.nome, b);
    li.appendChild(b);
    ranking.appendChild(li);
  }

  // dados do GeoJSON chegam com 'centro' serializado quando vêm do evento do mapa
  function parse(props: Record<string, unknown> | null): PropsBairro {
    const p = { ...(props ?? {}) } as Record<string, unknown>;
    if (typeof p.centro === 'string') p.centro = JSON.parse(p.centro);
    return p as unknown as PropsBairro;
  }
  return mapa;
}
