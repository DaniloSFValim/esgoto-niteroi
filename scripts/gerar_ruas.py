"""Baixa o arruamento de Niterói do OpenStreetMap (Overpass) e grava public/dados/ruas.geojson.

Ruas © colaboradores do OpenStreetMap, licença ODbL (atribuição no mapa).
Uso: python3 -I scripts/gerar_ruas.py   (só biblioteca padrão)
Roda pela Action "Gerar arruamento" (o ambiente do GitHub tem acesso ao Overpass).
"""
import json
import urllib.parse
import urllib.request
from pathlib import Path

SAIDA = Path(__file__).resolve().parent.parent / "public" / "dados" / "ruas.geojson"
SERVIDORES = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter"]
CLASSE = {
    **{k: "principal" for k in ("motorway", "trunk", "primary", "secondary", "motorway_link", "trunk_link", "primary_link", "secondary_link")},
    **{k: "coletora" for k in ("tertiary", "tertiary_link")},
    **{k: "local" for k in ("residential", "unclassified", "living_street", "pedestrian", "road")},
}
CONSULTA = f"""[out:json][timeout:240];
area["name"="Niterói"]["boundary"="administrative"]["admin_level"="8"]->.a;
way["highway"~"^({'|'.join(CLASSE)})$"](area.a);
out tags geom;"""


def baixar():
    erro = None
    for url in SERVIDORES:
        try:
            corpo = urllib.parse.urlencode({"data": CONSULTA}).encode()
            req = urllib.request.Request(url, data=corpo, headers={"User-Agent": "esgoto-niteroi/1.0"})
            with urllib.request.urlopen(req, timeout=300) as r:
                return json.load(r)
        except Exception as e:  # tenta o próximo servidor
            erro = e
    raise SystemExit(f"Overpass indisponível: {erro}")


def main():
    dados = baixar()
    feats = []
    for w in dados.get("elements", []):
        geo = w.get("geometry") or []
        if w.get("type") != "way" or len(geo) < 2:
            continue
        t = w.get("tags", {})
        coords = []
        for p in geo:
            c = [round(p["lon"], 5), round(p["lat"], 5)]
            if not coords or coords[-1] != c:
                coords.append(c)
        if len(coords) < 2:
            continue
        props = {"c": CLASSE[t["highway"]]}
        if t.get("name"):
            props["n"] = t["name"]
        feats.append({"type": "Feature", "properties": props, "geometry": {"type": "LineString", "coordinates": coords}})
    if len(feats) < 3000:
        raise SystemExit(f"Arruamento veio com só {len(feats)} vias; não gravei.")
    feats.sort(key=lambda f: (f["properties"]["c"], f["properties"].get("n", ""), f["geometry"]["coordinates"][0]))
    SAIDA.write_text(json.dumps({"type": "FeatureCollection", "features": feats}, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"{len(feats)} vias gravadas em {SAIDA.name}")


if __name__ == "__main__":
    main()
