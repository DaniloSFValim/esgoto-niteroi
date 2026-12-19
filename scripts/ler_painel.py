"""Lê o painel público (Power BI) da Águas de Niterói e grava public/dados/painel.json.

Usa a mesma consulta que o navegador faz para desenhar o painel publicado na web,
sem senha. Não há API documentada: se a concessionária mudar o painel, o script
para com erro e o site continua com os últimos dados gravados.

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


def limpa_bacia(b):
    return b.removeprefix("Bacia ").strip()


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
    if antigo and {**antigo, "lido_em": None} == {**novo, "lido_em": None}:
        print("Painel sem mudança desde a última leitura.")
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
