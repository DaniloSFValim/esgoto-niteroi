"""Gera as camadas de contexto do mapa a partir dos shapefiles da concessionária.

  dados-fonte/rede-esgoto/Rede_de_Esgoto.shp  -> public/dados/rede-esgoto-existente.geojson
  dados-fonte/etes/ETEs.shp                   -> public/dados/etes.geojson

O .prj dos arquivos diz SIRGAS 2000 / UTM 23S, mas as coordenadas estão em SAD69 / UTM 23S
(EPSG:29193): lidas como SIRGAS, a rede cai ~65 m a sudoeste das ruas. Comparando com o
arruamento do OpenStreetMap, a leitura como SAD69 é a que encaixa. Saída em WGS 84 (GeoJSON).
A rede sai só com o traçado (sem diâmetro ou cota), simplificada a ~1 m.
Uso: pip install pyshp pyproj shapely && python3 -I scripts/gerar_rede.py
"""
import json
from pathlib import Path

import shapefile
from pyproj import Transformer
from shapely.geometry import LineString

RAIZ = Path(__file__).resolve().parent.parent
FONTE = RAIZ / 'dados-fonte'
SAIDA = RAIZ / 'public' / 'dados'
utm_para_wgs = Transformer.from_crs('EPSG:29193', 'EPSG:4326', always_xy=True).transform
CASAS = 5  # ~1 m


# Mesmo lida como SAD69, a rede fica ~10 m ao norte das ruas (mediana de 6,5 m até o eixo da rua
# mais próxima). Deslocando 9,5 m ao sul e 0,5 m a leste, a mediana cai para 2,5 m, o mesmo
# encaixe do traçado da obra que vem do painel (3,3 m sem ajuste). Medido contra o OpenStreetMap.
AJUSTE_E, AJUSTE_N = 0.5, -9.5


def para_wgs(coords):
    return [[round(v, CASAS) for v in utm_para_wgs(x + AJUSTE_E, y + AJUSTE_N)] for x, y in coords]


def rede():
    r = shapefile.Reader(str(FONTE / 'rede-esgoto' / 'Rede_de_Esgoto.shp'), encoding='utf-8')
    linhas, metros, descartados = [], 0.0, 0
    for s in r.shapes():
        if not s.points:
            descartados += 1
            continue
        partes = list(s.parts) + [len(s.points)]
        for a, b in zip(partes, partes[1:]):
            pts = s.points[a:b]
            if len(pts) < 2:
                continue
            ln = LineString(pts)
            metros += ln.length
            ln = ln.simplify(1.0, preserve_topology=False)
            linhas.append(para_wgs(ln.coords))
    geo = {
        'type': 'FeatureCollection',
        'features': [{'type': 'Feature', 'properties': {}, 'geometry': {'type': 'MultiLineString', 'coordinates': linhas}}],
    }
    (SAIDA / 'rede-esgoto-existente.geojson').write_text(json.dumps(geo, separators=(',', ':')), encoding='utf-8')
    return round(metros), len(linhas), descartados


def etes():
    r = shapefile.Reader(str(FONTE / 'etes' / 'ETEs.shp'), encoding='utf-8')
    campos = [f[0] for f in r.fields[1:]]
    feats = []
    for s, rec in zip(r.shapes(), r.records()):
        d = dict(zip(campos, rec))
        x, y = utm_para_wgs(s.points[0][0] + AJUSTE_E, s.points[0][1] + AJUSTE_N)
        feats.append({
            'type': 'Feature',
            'properties': {
                'nome': d['tx_nome'].strip(),
                'capacidade': d['tx_capacid'].strip() or None,
                'bairro': d['tx_bairro'].strip(),
                'atende': d['tx_bairros'].strip() or None,
                'tratamento': d['tx_tipo_tr'].strip() or None,
            },
            'geometry': {'type': 'Point', 'coordinates': [round(x, CASAS), round(y, CASAS)]},
        })
    feats.sort(key=lambda f: f['properties']['nome'])
    geo = {'type': 'FeatureCollection', 'features': feats}
    (SAIDA / 'etes.geojson').write_text(json.dumps(geo, ensure_ascii=False, indent=1), encoding='utf-8')
    return len(feats)


if __name__ == '__main__':
    m, n, d = rede()
    print(f'rede: {m / 1000:.1f} km em {n} trechos ({d} geometria vazia descartada)')
    print(f'etes: {etes()} estações')
