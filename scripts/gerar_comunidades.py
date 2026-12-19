"""Baixa a delimitação das comunidades (favelas) de Niterói, do SIGeo, e grava
public/dados/comunidades.geojson para a camada do mapa.

Fonte: Prefeitura de Niterói, SIGeo, camada "Comunidades" (Secretaria de Urbanismo e Mobilidade, UDU).
Uso: python3 -I scripts/gerar_comunidades.py   (só biblioteca padrão). Roda também na Action "Gerar arruamento".
"""
import json
import urllib.parse
import urllib.request
from pathlib import Path

SAIDA = Path(__file__).resolve().parent.parent / "public" / "dados" / "comunidades.geojson"
URL = "https://services8.arcgis.com/TpaOLI1HCh5AcRQB/arcgis/rest/services/Grouplayer_SMU_UDU_AGOL/FeatureServer/110"


def limpo(v):
    v = (v or "").strip()
    return None if v in ("", "-", "Não identificada") else v


def main():
    q = urllib.parse.urlencode({"where": "1=1", "outFields": "tx_nome", "outSR": 4326, "f": "geojson",
                                "geometryPrecision": 5, "resultRecordCount": 2000})
    req = urllib.request.Request(f"{URL}/query?{q}", headers={"User-Agent": "esgoto-niteroi/1.0"})
    with urllib.request.urlopen(req, timeout=120) as r:
        dados = json.load(r)
    feats = []
    for f in dados.get("features", []):
        if not f.get("geometry"):
            continue
        p = f["properties"]
        feats.append({"type": "Feature", "geometry": f["geometry"],
                      "properties": {"nome": limpo(p.get("tx_nome"))}})
    if len(feats) < 80:
        raise SystemExit(f"Comunidades veio com só {len(feats)} áreas; não gravei.")
    feats.sort(key=lambda f: (f["properties"]["nome"] or "", json.dumps(f["geometry"])[:40]))
    SAIDA.write_text(json.dumps({"type": "FeatureCollection", "features": feats}, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"{len(feats)} comunidades gravadas em {SAIDA.name}")


if __name__ == "__main__":
    main()
