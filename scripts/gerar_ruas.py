"""Baixa o arruamento oficial de Niterói (SIGeo, Prefeitura) e grava public/dados/ruas.geojson.

Geometria e nomes: camada "Logradouros" do SIGeo (eixos oficiais de logradouro).
Hierarquia viária: camada "Hierarquia_temporaria" da NitTrans, também no SIGeo, ligada pelo nome
(quando o nome se repete, vale o trecho mais próximo).

Trocamos o OpenStreetMap por esta base porque a rede de esgoto da concessionária encaixa melhor
nela: mediana de 2,3 m até o eixo e 90% dos pontos a até 17 m (no OSM, 2,7 m e 31 m).

Uso: python3 -I scripts/gerar_ruas.py   (só biblioteca padrão)
Roda também pela Action "Gerar arruamento", no dia 1º de cada mês.
"""
import json
import math
import urllib.parse
import urllib.request
from collections import defaultdict
from pathlib import Path

SAIDA = Path(__file__).resolve().parent.parent / "public" / "dados" / "ruas.geojson"
BASE = "https://services8.arcgis.com/TpaOLI1HCh5AcRQB/arcgis/rest/services"
LOGRADOUROS = f"{BASE}/Grouplayer_LOGRADOUROS_AGOL/FeatureServer/10"
HIERARQUIA = f"{BASE}/Hierarquia_temporaria/FeatureServer/0"
CLASSE = {"Eixo": "principal", "Arterial": "principal", "Coletora": "coletora"}  # o resto é local


def baixar(url, campos):
    feats, inicio = [], 0
    while True:
        q = urllib.parse.urlencode({"where": "1=1", "outFields": campos, "outSR": 4326, "f": "geojson",
                                    "resultOffset": inicio, "resultRecordCount": 2000})
        req = urllib.request.Request(f"{url}/query?{q}", headers={"User-Agent": "esgoto-niteroi/1.0"})
        with urllib.request.urlopen(req, timeout=120) as r:
            pagina = json.load(r).get("features", [])
        feats += pagina
        inicio += len(pagina)
        if len(pagina) < 2000:
            return feats


def chave(tipo, nome):
    return f"{(tipo or '').strip()} {(nome or '').strip()}".strip().lower()


def linhas(geom):
    if not geom:
        return []
    return geom["coordinates"] if geom["type"] == "MultiLineString" else [geom["coordinates"]]


def meio(geom):
    pts = [p for l in linhas(geom) for p in l]
    return pts[len(pts) // 2] if pts else (0, 0)


def main():
    hier = defaultdict(list)
    for f in baixar(HIERARQUIA, "ST_TYPE,ST_NO,Hierarquia"):
        p = f["properties"]
        hier[chave(p["ST_TYPE"], p["ST_NO"])].append((meio(f["geometry"]), (p.get("Hierarquia") or "").strip()))

    feats = []
    for f in baixar(LOGRADOUROS, "tx_tipo,tx_nome"):
        p = f["properties"]
        partes = []
        for l in linhas(f["geometry"]):
            c = []
            for x, y in l:
                ponto = [round(x, 5), round(y, 5)]
                if not c or c[-1] != ponto:
                    c.append(ponto)
            if len(c) >= 2:
                partes.append(c)
        if not partes:
            continue
        k = chave(p["tx_tipo"], p["tx_nome"])
        classe = "local"
        if hier.get(k):
            mx, my = meio(f["geometry"])
            _, h = min(hier[k], key=lambda t: math.hypot(t[0][0] - mx, t[0][1] - my))
            classe = CLASSE.get(h, "local")
        props = {"c": classe}
        nome = (p.get("tx_nome") or "").strip()
        tipo = (p.get("tx_tipo") or "").strip()
        if nome and nome not in ("-", "?"):
            props["n"] = f"{tipo} {nome}".strip() if tipo and tipo != "Sem Tipo" else nome
        geom = {"type": "LineString", "coordinates": partes[0]} if len(partes) == 1 else {"type": "MultiLineString", "coordinates": partes}
        feats.append({"type": "Feature", "properties": props, "geometry": geom})

    if len(feats) < 2500:
        raise SystemExit(f"Arruamento veio com só {len(feats)} logradouros; não gravei.")
    feats.sort(key=lambda f: (f["properties"]["c"], f["properties"].get("n", ""), json.dumps(f["geometry"]["coordinates"])[:40]))
    SAIDA.write_text(json.dumps({"type": "FeatureCollection", "features": feats}, ensure_ascii=False, separators=(",", ":")) + "\n")
    cont = defaultdict(int)
    for f in feats:
        cont[f["properties"]["c"]] += 1
    print(f"{len(feats)} logradouros gravados em {SAIDA.name}: {dict(cont)}")


if __name__ == "__main__":
    main()
