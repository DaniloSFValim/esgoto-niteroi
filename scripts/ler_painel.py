"""Lê o painel público (Power BI) da Águas de Niterói e grava public/dados/painel.json.

Usa a mesma consulta que o navegador faz para desenhar o painel publicado na web,
sem senha. Não há API documentada: se a concessionária mudar o painel, o script
para com erro e o site continua com os últimos dados gravados.

Também grava o histórico diário que o painel guarda (public/dados/historico-diario.csv,
refeito inteiro a cada leitura) e uma cópia do painel.json a cada atualização da
concessionária (historico/painel/AAAA-MM-DD.json), para os períodos do site e do PDF.

Uso: python3 -I scripts/ler_painel.py   (só biblioteca padrão)
"""
import gzip
import json
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
SAIDA = RAIZ / "public" / "dados"
FOTOS = RAIZ / "historico" / "painel"

CHAVE = "1ea1271d-d2c0-43c4-850b-4d11c8783f5f"  # chave pública do painel (aparece no link)
API = "https://wabi-brazil-south-e-primary-api.analysis.windows.net/public/reports"
DATASET = "a976f55f-79dc-4e21-99f2-21378a511d4f"
RELATORIO = "4aaafd68-84d6-4e14-ba2b-cf4037928518"
MODELO = 237139
LINK = "https://app.powerbi.com/view?r=eyJrIjoiMWVhMTI3MWQtZDJjMC00M2M0LTg1MGItNGQxMWM4NzgzZjVmIiwidCI6IjIyNWVlOTg5LTAzZmQtNDkyNy05ZjM4LWNiZjU1Y2YzMDZhZCJ9"

E = "Executado Obra Lean"
S = "Serviços por Ano"
MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"]


def http(url, corpo=None):
    cab = {"X-PowerBI-ResourceKey": CHAVE, "User-Agent": "esgoto-niteroi/1.0", "Accept-Encoding": "gzip"}
    if corpo is not None:
        cab["Content-Type"] = "application/json"
        corpo = json.dumps(corpo).encode()
    with urllib.request.urlopen(urllib.request.Request(url, data=corpo, headers=cab), timeout=90) as r:
        b = r.read()
    if b[:2] == b"\x1f\x8b":
        b = gzip.decompress(b)
    return json.loads(b)


# ---------------------------------------------------------------- montagem das consultas
_apelidos = {}


def _ref(ent):
    return {"SourceRef": {"Source": _apelidos.setdefault(ent, f"t{len(_apelidos)}")}}


def coluna(ent, prop):
    return {"Column": {"Expression": _ref(ent), "Property": prop}, "Name": f"{ent}.{prop}"}


def medida(ent, prop):
    return {"Measure": {"Expression": _ref(ent), "Property": prop}, "Name": f"{ent}.{prop}"}


def soma(ent, prop):
    return {"Aggregation": {"Expression": {"Column": {"Expression": _ref(ent), "Property": prop}}, "Function": 0}, "Name": f"Sum({ent}.{prop})"}


def nivel_data(nivel):
    hier = {"Expression": {"PropertyVariationSource": {"Expression": _ref("Calendario"), "Name": "Variation", "Property": "Date"}}, "Hierarchy": "Hierarquia de datas"}
    return {"HierarchyLevel": {"Expression": {"Hierarchy": hier}, "Level": nivel}, "Name": f"Calendario.{nivel}"}


def _fontes(obj, achadas):
    if isinstance(obj, dict):
        if isinstance(obj.get("Source"), str):
            achadas.append(obj["Source"])
        for v in obj.values():
            _fontes(v, achadas)
    elif isinstance(obj, list):
        for v in obj:
            _fontes(v, achadas)
    return achadas


def consulta(*sel):
    inv = {v: k for k, v in _apelidos.items()}
    de = [{"Name": a, "Entity": inv[a], "Type": 0} for a in dict.fromkeys(_fontes(list(sel), []))]
    cmd = {"SemanticQueryDataShapeCommand": {
        "Query": {"Version": 2, "From": de, "Select": list(sel)},
        "Binding": {"Primary": {"Groupings": [{"Projections": list(range(len(sel)))}]},
                    "DataReduction": {"DataVolume": 4, "Primary": {"Window": {"Count": 30000}}}, "Version": 1},
        "ExecutionMetricsKind": 1}}
    corpo = {"version": "1.0.0", "cancelQueries": [], "modelId": MODELO, "queries": [{
        "Query": {"Commands": [cmd]}, "QueryId": "",
        "ApplicationContext": {"DatasetId": DATASET, "Sources": [{"ReportId": RELATORIO}]}}]}
    return decodificar(http(f"{API}/querydata?synchronous=true", corpo), len(sel))


def decodificar(resp, n):
    """Converte o formato compacto do Power BI (DSR) em linhas. R = repete o valor anterior, Ø = vazio."""
    dsr = resp["results"][0]["result"]["data"]["dsr"]
    if "DS" not in dsr:
        raise SystemExit(f"Resposta inesperada do painel: {json.dumps(dsr)[:400]}")
    ds = dsr["DS"][0]
    if ds.get("RT"):  # há mais páginas: não deveria acontecer com estas consultas pequenas
        raise SystemExit("O painel devolveu resultado paginado; ajuste a consulta.")
    dic = ds.get("ValueDicts", {})
    linhas = ds["PH"][0].get("DM0", []) if ds.get("PH") else []
    esquema, saida, ant = None, [], [None] * n
    for lin in linhas:
        esquema = lin.get("S", esquema)
        valores = iter(lin.get("C", []))
        rep, vaz = lin.get("R", 0), lin.get("Ø", 0)
        atual = []
        for i in range(n):
            if rep >> i & 1:
                v = ant[i]
            elif vaz >> i & 1:
                v = None
            else:
                v = next(valores, None)
                dn = esquema[i].get("DN") if esquema and i < len(esquema) else None
                if dn and isinstance(v, int):
                    v = dic[dn][v]
            atual.append(v)
        ant = atual
        saida.append(atual)
    return saida


def num(v):
    """Decimais longos vêm como texto ("41741.889999999992")."""
    return None if v in (None, "") else float(v)


def mes_iso(ano, nome):
    return f"{int(ano)}-{MESES.index(nome) + 1:02d}"


# ---------------------------------------------------------------- leitura
def ler():
    modelo = http(f"{API}/{CHAVE}/modelsAndExploration?preferReadOnlySession=true")["models"][0]
    atualizado_utc = datetime.fromtimestamp(int(modelo["lastRefreshTime"][6:-2]) / 1000, timezone.utc)

    [[rede, recalque, eee, lig]] = consulta(medida(E, "Extensão Executada Acumulada"), medida(E, "Recalque Acumulado"),
                                             medida(E, "Medida EEE executada"), soma(E, "Ligações (und)"))
    [[p_rede, p_rec, p_eee, p_lig]] = consulta(soma(S, "Rede"), soma(S, "Recalque"), soma(S, "Elevatória"), soma(S, "Ligações"))

    bacias = consulta(coluna(E, "Bacia"), medida(E, "Extensão Executada Acumulada"), soma(E, "Ligações (und)"), medida(E, "Recalque Acumulado"))
    mensal = consulta(nivel_data("Ano"), nivel_data("Mês"), soma(S, "Rede Acumulado"), medida(E, "Executado Acumulado"))
    mensal_bacia = consulta(coluna(E, "Bacia"), nivel_data("Ano"), nivel_data("Mês"), medida(E, "Executado Acumulado"))

    mes_atual = atualizado_utc.strftime("%Y-%m")
    serie = []
    for ano, mes, prev, exe in mensal:
        m = mes_iso(ano, mes)
        serie.append({"mes": m, "previsto_m": round(num(prev) or 0, 1), "executado_m": round(num(exe), 1) if exe is not None and m <= mes_atual else None})
    por_bacia_mes = {}
    for bacia, ano, mes, exe in mensal_bacia:
        m = mes_iso(ano, mes)
        if bacia and m <= mes_atual and exe is not None:
            por_bacia_mes.setdefault(limpa_bacia(bacia), []).append({"mes": m, "executado_m": round(num(exe), 1)})

    total = {"rede_m": round(num(rede), 1), "ligacoes": int(num(lig)), "recalque_m": round(num(recalque), 1), "elevatorias": int(num(eee))}
    previsto = {"rede_m": round(num(p_rede), 1), "ligacoes": round(num(p_lig)), "recalque_m": round(num(p_rec), 1), "elevatorias": round(num(p_eee))}
    return {
        "fonte": "Painel público da Águas de Niterói (Power BI)",
        "link": LINK,
        "atualizado_em": atualizado_utc.isoformat(timespec="minutes").replace("+00:00", "Z"),
        "lido_em": datetime.now(timezone.utc).isoformat(timespec="minutes").replace("+00:00", "Z"),
        "executado": total,
        "previsto_programa": previsto,
        "fim_previsto": serie[-1]["mes"] if serie else None,
        "por_bacia": sorted(
            [{"bacia": limpa_bacia(b), "rede_m": round(num(r) or 0, 1), "ligacoes": int(num(l) or 0), "recalque_m": None if rc is None else round(num(rc), 1),
              "mensal": por_bacia_mes.get(limpa_bacia(b), [])}
             for b, r, l, rc in bacias if b],
            key=lambda x: -x["rede_m"]),
        "mensal": [s for s in serie if s["previsto_m"] or s["executado_m"]],
    }


SITUACAO = {"Executado": "executado", "Em Andamento": "andamento", "Não Executado": "previsto"}


def ordenar_vertices(pts):
    """O painel devolve os vértices de cada trecho sem ordem: refaz a linha pelo vizinho mais próximo,
    começando pela ponta mais afastada do centro. Quase todos os trechos têm só 2 vértices."""
    if len(pts) <= 2:
        return pts
    cx, cy = sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)
    resto = list(pts)
    atual = max(resto, key=lambda p: (p[0] - cx) ** 2 + (p[1] - cy) ** 2)
    linha = [atual]
    resto.remove(atual)
    while resto:
        atual = min(resto, key=lambda p: (p[0] - atual[0]) ** 2 + (p[1] - atual[1]) ** 2)
        linha.append(atual)
        resto.remove(atual)
    return linha


def ler_obra():
    """Traçado do projeto da universalização, com a situação de cada trecho marcada pela concessionária."""
    U = "Universalização"
    linhas = consulta(coluna(U, "properties.fid"), coluna(U, "properties.LAYER"), coluna(U, "properties.LENGTH"),
                      coluna(U, "Status"), coluna(U, "Latitude"), coluna(U, "Longitude"), coluna(U, "Bacia"))
    trechos = {}
    for fid, ano, comp, status, x, y, bacia in linhas:  # no painel, "Latitude" guarda a longitude e vice-versa
        if fid is None or x is None or y is None or status not in SITUACAO:
            continue
        x, y = num(x), num(y)
        lon, lat = (x, y) if x < -40 else (y, x)
        bacia = limpa_bacia(bacia or "").replace("Toque-toque", "Toque-Toque") or None
        t = trechos.setdefault(fid, {"ano": ano, "m": num(comp) or 0, "sit": SITUACAO[status], "bacia": bacia, "pts": []})
        p = (round(lon, 5), round(lat, 5))
        if p not in t["pts"]:
            t["pts"].append(p)
    grupos = {}
    for t in trechos.values():
        if len(t["pts"]) < 2:
            continue
        g = grupos.setdefault((t["sit"], t["ano"], t["bacia"]), {"m": 0.0, "linhas": []})
        g["m"] += t["m"]
        g["linhas"].append([list(p) for p in ordenar_vertices(t["pts"])])
    ordem = {"previsto": 0, "andamento": 1, "executado": 2}
    feats = [{"type": "Feature", "properties": {"situacao": sit, "ano": ano, "bacia": bacia, "km": round(g["m"] / 1000, 2)},
              "geometry": {"type": "MultiLineString", "coordinates": g["linhas"]}}
             for (sit, ano, bacia), g in sorted(grupos.items(), key=lambda kv: (ordem[kv[0][0]], kv[0][1] or "9999", kv[0][2] or ""))]
    if sum(len(f["geometry"]["coordinates"]) for f in feats) < 1000:
        raise SystemExit("Traçado do painel veio com menos de 1.000 trechos.")
    return {"type": "FeatureCollection", "features": feats}


def limpa_bacia(b):
    return b.removeprefix("Bacia ").strip()


def ler_historico():
    """Série diária do painel desde o primeiro registro: rede acumulada e o que foi lançado em cada dia."""
    medidas = [medida(E, "Executado Acumulado"), soma(E, "Ligações (und)"), medida(E, "Recalque Acumulado"), medida(E, "Medida EEE executada")]
    dias = [nivel_data("Ano"), nivel_data("Mês"), nivel_data("Dia")]
    linhas = [["Total", *x] for x in consulta(*dias, *medidas)] + consulta(coluna(E, "Bacia"), *dias, *medidas)
    saida, ultimo = [], {}
    for bacia, ano, mes, dia, acum, lig, rec, eee in linhas:
        if not bacia or acum is None:
            continue
        bacia = limpa_bacia(bacia)
        acum = round(num(acum), 1)
        lig, rec, eee = (num(lig) or 0), (num(rec) or 0), (num(eee) or 0)
        if acum == ultimo.get(bacia) and not (lig or rec or eee):
            continue  # dia sem lançamento (o calendário do painel repete o acumulado)
        ultimo[bacia] = acum
        saida.append((f"{mes_iso(ano, mes)}-{int(dia):02d}", bacia, acum, int(lig), round(rec, 2), int(eee)))
    saida.sort(key=lambda x: (x[0], x[1] != "Total", x[1]))
    return saida


def gravar_historico(linhas, novo):
    total = [x for x in linhas if x[1] == "Total"]
    if not total or abs(total[-1][2] - novo["executado"]["rede_m"]) > 1:
        raise SystemExit(f"Histórico diário não fecha com o total do painel: {total[-1] if total else 'vazio'}")
    texto = "data,bacia,rede_acumulada_m,ligacoes_no_dia,recalque_no_dia_m,elevatorias_no_dia\n"
    texto += "".join(",".join(str(v) for v in x) + "\n" for x in linhas)
    (SAIDA / "historico-diario.csv").write_text(texto)


def conferir(novo, antigo):
    ex, pr = novo["executado"], novo["previsto_programa"]
    erros = []
    if not 100_000 <= pr["rede_m"] <= 500_000:
        erros.append(f"rede prevista fora do esperado: {pr['rede_m']}")
    if not 0 < ex["rede_m"] <= pr["rede_m"]:
        erros.append(f"rede executada fora do esperado: {ex['rede_m']}")
    soma_bacias = sum(b["rede_m"] for b in novo["por_bacia"])
    if abs(soma_bacias - ex["rede_m"]) > 1:
        erros.append(f"soma das bacias ({soma_bacias}) não bate com o total ({ex['rede_m']})")
    if len(novo["mensal"]) < 12:
        erros.append("série mensal curta demais")
    if antigo and ex["rede_m"] < antigo["executado"]["rede_m"] * 0.95:
        erros.append(f"rede executada caiu mais de 5%: {antigo['executado']['rede_m']} -> {ex['rede_m']}")
    if erros:
        raise SystemExit("Dados do painel não passaram na conferência:\n- " + "\n- ".join(erros))


def main():
    destino = SAIDA / "painel.json"
    antigo = json.loads(destino.read_text()) if destino.exists() else None
    novo = ler()
    conferir(novo, antigo)
    gravar_historico(ler_historico(), novo)
    foto = FOTOS / f"{novo['atualizado_em'][:10]}.json"
    if not foto.exists():  # uma cópia por atualização da concessionária: guarda o que o painel mostrava naquele dia
        FOTOS.mkdir(parents=True, exist_ok=True)
        foto.write_text(json.dumps({k: v for k, v in novo.items() if k != "lido_em"}, ensure_ascii=False, indent=1) + "\n")
    obra = json.dumps(ler_obra(), ensure_ascii=False, separators=(",", ":")) + "\n"
    arq_obra = SAIDA / "obra.geojson"
    obra_mudou = not arq_obra.exists() or arq_obra.read_text() != obra
    if obra_mudou:
        arq_obra.write_text(obra)
    if antigo and {**antigo, "lido_em": None} == {**novo, "lido_em": None}:
        print("Painel sem mudança desde a última leitura." + (" Traçado atualizado." if obra_mudou else ""))
        return
    destino.write_text(json.dumps(novo, ensure_ascii=False, separators=(",", ":")) + "\n")
    linhas = ["mes,rede_prevista_acumulada_m,rede_executada_acumulada_m"]
    linhas += [f"{s['mes']},{s['previsto_m']},{'' if s['executado_m'] is None else s['executado_m']}" for s in novo["mensal"]]
    (SAIDA / "painel-rede-mensal.csv").write_text("\n".join(linhas) + "\n")
    ex = novo["executado"]
    print(f"Painel atualizado em {novo['atualizado_em']}: {ex['rede_m']} m de rede, {ex['ligacoes']} ligações, "
          f"{ex['recalque_m']} m de recalque, {ex['elevatorias']} elevatórias.")


if __name__ == "__main__":
    sys.exit(main())
