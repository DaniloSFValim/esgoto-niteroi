"""Gera os dados do site a partir das planilhas do Ofício DIR nº 568/2026.

Uso:  python3 -I scripts/gerar_dados.py
Lê:   dados-fonte/anexo2-produto-I.xlsx, dados-fonte/anexo4-produto-II.xlsx,
      dados-fonte/bairros-niteroi.geojson
Gera: public/dados/universalizacao.json  (tudo que o site mostra)
      public/dados/bairros.geojson       (limites oficiais + rede executada por bairro)
      public/dados/*.csv                 (dados abertos, separador ';', UTF-8 com BOM)

Os números são os da concessionária, sem correção. O que parece duplicado ou fora
do padrão é sinalizado em "observacoes", nunca alterado em silêncio.
"""
import csv
import json
import re
import unicodedata
from pathlib import Path

import openpyxl

RAIZ = Path(__file__).resolve().parent.parent
FONTE = RAIZ / "dados-fonte"
SAIDA = RAIZ / "public" / "dados"

RELATORIO = {
    "oficio": "Ofício DIR nº 568/2026",
    "data": "2026-12-18",
    "referencia": "Ofício C.G.S.C. nº 1-013/2026",
    "concessionaria": "Águas de Niterói",
    "destinatario": "ION – Coordenadoria de Gestão dos Serviços Concedidos",
    "gerado_em": "2026-12-19",  # data em que estes dados foram publicados; atualize junto com o ofício
}

# Rede instalada por mês em 2027, conforme os relatórios de execução da concessionária.
# Exemplo: [{"mes": "2027-01", "rede_m": 4100.5}]
REALIZADO_2027 = []

# Status das 6 regiões priorizadas, transcrito do ofício (págs. 4 a 9).
REGIOES = [
    {"nome": "Santa Bárbara", "bacia": "Sapê", "situacao": "Concluído", "rede_m": 4372.95, "elevatorias": 3, "recalque_m": 156.55, "ligacoes": 411, "obs": ""},
    {"nome": "Maceió", "bacia": "Icaraí", "situacao": "Em andamento", "rede_m": 4943.6, "elevatorias": 1, "recalque_m": 387.5, "ligacoes": 543, "obs": ""},
    {"nome": "Largo da Batalha / Badu", "bacia": "Icaraí", "situacao": "Em andamento", "rede_m": 1855, "elevatorias": 2, "recalque_m": 737, "ligacoes": 141,
     "obs": "Alguns trechos foram adiados para 2027 para atender outras demandas prioritárias."},
    {"nome": "Engenhoca", "bacia": "Barreto", "situacao": "Em andamento", "rede_m": 6469.6, "elevatorias": 1, "recalque_m": 202.8, "ligacoes": 480,
     "obs": "A ordem de execução entre logradouros mudou por interferências ou demandas prioritárias."},
    {"nome": "Preventório – ASPERJ", "bacia": "Icaraí", "situacao": "Concluído", "rede_m": 675.15, "elevatorias": None, "recalque_m": None, "ligacoes": None,
     "obs": "3 tanques (TTS). Logradouro: Avenida Sylvio Picanço."},
    {"nome": "Bacia Sapê", "bacia": "Sapê", "situacao": "Em andamento", "rede_m": 7173.22, "elevatorias": 3, "recalque_m": 209.6, "ligacoes": 590,
     "obs": "A ordem de execução entre logradouros mudou por interferências ou demandas prioritárias."},
]

BACIAS = {"BARRETO": "Barreto", "CAMBOINHAS": "Camboinhas", "ICARAÍ": "Icaraí", "ITAIPU": "Itaipu",
          "SAPÊ": "Sapê", "TOQUE TOQUE": "Toque Toque", "MARIA PAULA": "Maria Paula"}

SERVICOS = {"Rede": "rede", "Elevatória": "elevatorias", "Recalque": "recalque", "Ligações de esgoto": "ligacoes"}


def chave(s: str) -> str:
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z]", "", s)


def limpa(v):
    return re.sub(r"\s+", " ", str(v)).strip() if v is not None else ""


def num(v):
    return round(float(v), 2) if isinstance(v, (int, float)) else None


def bacia_nome(v):
    v = limpa(v).upper()
    return BACIAS.get(v) if v else None


# ---------------------------------------------------------------- bairros
geo = json.loads((FONTE / "bairros-niteroi.geojson").read_text(encoding="utf-8"))
OFICIAIS = {chave(f["properties"]["nome"]): f["properties"]["nome"] for f in geo["features"]}


def bairro_oficial(nome: str):
    return OFICIAIS.get(chave(nome)) if nome else None


def centro(geom):
    """Centroide de área do maior anel externo (bom o bastante para o símbolo do bairro)."""
    aneis = [geom["coordinates"][0]] if geom["type"] == "Polygon" else [p[0] for p in geom["coordinates"]]

    def area_c(r):
        a = cx = cy = 0.0
        for (x0, y0), (x1, y1) in zip(r, r[1:]):
            k = x0 * y1 - x1 * y0
            a += k
            cx += (x0 + x1) * k
            cy += (y0 + y1) * k
        return a / 2, cx / (3 * a), cy / (3 * a)

    a, x, y = max((area_c(r) for r in aneis), key=lambda t: abs(t[0]))
    return [round(x, 5), round(y, 5)]


# ---------------------------------------------------------------- Ano I (Anexo 2)
wb = openpyxl.load_workbook(FONTE / "anexo2-produto-I.xlsx", data_only=True)

resumo = {}
for r in wb["Resumo Execução 25_26"].iter_rows(min_row=2, values_only=True):
    if r[0]:
        resumo[limpa(r[0])] = {"rede_m": num(r[1]), "recalque_m": num(r[2]), "ligacoes": num(r[3]), "elevatorias": num(r[4])}

itens = []


def add(tipo, bacia, bairro, logradouro, r):
    itens.append({
        "tipo": tipo, "bacia": bacia, "bairro_informado": bairro, "bairro": bairro_oficial(bairro),
        "logradouro": logradouro, "rede_m": num(r[3]), "recalque_m": num(r[4]),
        "ligacoes": num(r[5]), "elevatorias": num(r[6]),
    })


bacia = None
for r in wb["Dados por Bacia"].iter_rows(min_row=2, values_only=True):
    if r[0]:
        bacia = bacia_nome(r[0])
    log = limpa(r[2])
    if not log or log.upper().startswith("TOTAL"):
        continue
    add("Logradouro público", bacia, limpa(r[1]), log, r)

secao = None
bacia = bairro = None
for r in wb["Comunidades & Condomínios "].iter_rows(values_only=True):
    c0 = limpa(r[0]).upper()
    if c0.startswith("CONDOMÍNIO /"):
        secao = "Condomínio ou loteamento"; continue
    if c0 == "COMUNIDADES":
        secao = "Comunidade"; continue
    if c0 == "BACIA":
        continue
    log = limpa(r[2])
    if not log or log.upper().startswith("TOTAL"):
        continue
    if r[0]:
        bacia = bacia_nome(r[0])
    if r[1]:
        bairro = limpa(r[1])
    add(secao, bacia, bairro, log, r)

# Valores do Ano I por bacia. A 2ª coluna "REDE" da planilha é o recalque (bate com o preço/m de recalque).
fin_ano1 = []
for r in wb["Financeiro"].iter_rows(min_row=3, values_only=True):
    nome = limpa(r[0])
    if not nome or nome.startswith("TOTAL"):
        continue
    fin_ano1.append({"grupo": BACIAS.get(nome.upper(), nome.capitalize() if nome.isupper() else nome),
                     "rede": num(r[1]), "recalque": num(r[2]), "ligacoes": num(r[3]), "elevatorias": num(r[4])})
total_fin_ano1 = round(sum(sum(v for k, v in g.items() if k != "grupo") for g in fin_ano1), 2)

# ---------------------------------------------------------------- 2027 (Anexo 4)
wb2 = openpyxl.load_workbook(FONTE / "anexo4-produto-II.xlsx", data_only=True)

previstos = []
ws = wb2["LOGRADOUROS PREVISTOS"]
colunas = {}  # índice da coluna -> bacia
for row in ws.iter_rows():
    for c in row:
        v = limpa(c.value)
        if not v:
            continue
        m = re.match(r"BACIA (.+?) - LOGRADOUROS", v)
        if m:
            b = bacia_nome(m.group(1))
            # o cabeçalho é mesclado em 3 colunas
            for k in range(c.column, c.column + 3):
                colunas[k] = (b, c.row)
            continue
        b = colunas.get(c.column)
        if b and c.row > b[1]:
            previstos.append({"bacia": b[0], "logradouro": v})


def chave_log(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"^(rua|r|travessa|trav|tv|estrada|estr|est|avenida|av)\.?\s+", "", s)
    return re.sub(r"[^a-z0-9]", "", s)


vistos = {}
for p in previstos:
    k = (p["bacia"], chave_log(p["logradouro"]))
    p["possivel_repeticao_de"] = vistos.get(k)
    vistos.setdefault(k, p["logradouro"])

MESES = []
cron = []
for aba, campo in (("CRONOGRAMA FÍSICO", "quantidade"), ("CRONOGRAMA FINANCEIRO", "valor")):
    ws = wb2[aba]
    linhas = [r for r in ws.iter_rows(values_only=True) if any(v is not None for v in r)]
    cab = next(r for r in linhas if any(hasattr(v, "month") for v in r))
    idx_meses = [i for i, v in enumerate(cab) if hasattr(v, "month")]
    meses = [f"{cab[i].year}-{cab[i].month:02d}" for i in idx_meses]
    MESES = meses
    grupo = None
    for r in linhas[linhas.index(cab) + 1:]:
        if r[1]:
            grupo = limpa(r[1]).replace("Bacia ", "")
        serv = SERVICOS.get(limpa(r[3]))
        if not serv or grupo == "TOTAL":
            continue
        for i, mes in zip(idx_meses, meses):
            v = num(r[i])
            if v:
                reg = next((x for x in cron if x["bacia"] == grupo and x["servico"] == serv and x["mes"] == mes), None)
                if not reg:
                    reg = {"bacia": grupo, "servico": serv, "mes": mes, "quantidade": None, "valor": None}
                    cron.append(reg)
                reg[campo] = v

premissas = {}
for r in wb2["CRONOGRAMA FÍSICO"].iter_rows(values_only=True):
    serv = SERVICOS.get(limpa(r[3]))
    if serv and serv not in premissas:
        premissas[serv] = f"{str(r[5]).replace('.', ',')} {limpa(r[6])}"

# ---------------------------------------------------------------- verificações
def soma(lista, campo):
    return round(sum(x[campo] or 0 for x in lista), 2)


pub = [i for i in itens if i["tipo"] == "Logradouro público"]
assert abs(soma(pub, "rede_m") - resumo["LOGRADOUROS PÚBLICOS"]["rede_m"]) < 0.05, "rede pública não bate com o resumo"
assert abs(soma(itens, "rede_m") - resumo["TOTAL"]["rede_m"]) < 0.05, "rede total não bate com o resumo"
tot_rede_2027 = sum(c["quantidade"] or 0 for c in cron if c["servico"] == "rede")
assert abs(tot_rede_2027 - 90741) < 1, tot_rede_2027

# ---------------------------------------------------------------- observações sobre os dados
dup = [p for p in previstos if p["possivel_repeticao_de"]]
observacoes = [
    "Os números são os informados pela concessionária no ofício e nas planilhas anexas, sem correção pela Prefeitura.",
    "Os valores em reais são estimativas da concessionária: quantidade multiplicada por um preço unitário fixo por serviço, igual em todas as bacias. Não são custo apurado.",
    "O planejamento de 2027 pode mudar durante a execução, por interferências com outras redes, mobilidade urbana ou logística, conforme o próprio ofício.",
    "A Travessa Vale Feliz (414,45 m de rede, 91 ligações) aparece tanto em condomínios quanto em comunidades, e o Condomínio Fazendinha (650 m de recalque, 1 elevatória) aparece em logradouros públicos e em condomínios. Os totais do ofício podem contar esses itens duas vezes.",
    "A linha \"Comunidades\" da bacia Icaraí soma 3.068,82 m de rede sem indicar logradouro nem bairro.",
    f"A lista de logradouros previstos para 2027 traz {len(previstos)} nomes, dos quais {len(dup)} parecem repetir outro nome da mesma bacia com grafia diferente (por exemplo, \"Travessa\" e \"Tv.\"). A lista não informa quantidade por logradouro.",
    "O mapa mostra a rede executada pelo bairro informado na planilha. Itens sem bairro oficial (\"Condominio\", \"Comunidade\", \"Atalaia\", \"Comunidade Maruí\") ficam fora do mapa, mas estão na lista e nos totais.",
    "O traçado das redes (DWG) e a classificação dos logradouros de 2027 (público, particular ou comunidade) ainda serão enviados pela concessionária.",
]

# ---------------------------------------------------------------- bairros para o mapa
por_bairro = {}
for i in itens:
    if i["bairro"]:
        b = por_bairro.setdefault(i["bairro"], {"rede_m": 0, "ligacoes": 0, "logradouros": 0})
        b["rede_m"] += i["rede_m"] or 0
        b["ligacoes"] += i["ligacoes"] or 0
        b["logradouros"] += 1
fora_mapa = round(sum(i["rede_m"] or 0 for i in itens if not i["bairro"]), 2)

for f in geo["features"]:
    nome = f["properties"]["nome"]
    b = por_bairro.get(nome, {})
    f["properties"].update({
        "rede_m": round(b.get("rede_m", 0), 2), "ligacoes": int(b.get("ligacoes", 0)),
        "logradouros": b.get("logradouros", 0), "centro": centro(f["geometry"]),
    })

dados = {
    "relatorio": RELATORIO,
    "ano1": {
        "periodo": "Novembro de 2025 a dezembro de 2026",
        "resumo": resumo,
        "regioes": REGIOES,
        "itens": itens,
        "financeiro": fin_ano1,
        "financeiro_total": total_fin_ano1,
        "rede_fora_do_mapa_m": fora_mapa,
    },
    "ano2": {
        "periodo": "Janeiro a dezembro de 2027",
        "meses": MESES,
        "cronograma": cron,
        "premissas": premissas,
        "logradouros": previstos,
    },
    "realizado_2027": REALIZADO_2027,
    "observacoes": observacoes,
}

SAIDA.mkdir(parents=True, exist_ok=True)
(SAIDA / "universalizacao.json").write_text(json.dumps(dados, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
(SAIDA / "bairros.geojson").write_text(json.dumps(geo, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def br(v):
    return "" if v is None else str(v).replace(".", ",")


def grava(nome, cab, linhas):
    with open(SAIDA / nome, "w", encoding="utf-8-sig", newline="") as fh:
        w = csv.writer(fh, delimiter=";")
        w.writerow(cab)
        w.writerows(linhas)


grava("ano1-execucao-por-logradouro.csv",
      ["tipo", "bacia", "bairro_informado", "bairro_oficial", "logradouro", "rede_m", "recalque_m", "ligacoes", "elevatorias"],
      [[i["tipo"], i["bacia"] or "", i["bairro_informado"] or "", i["bairro"] or "", i["logradouro"],
        br(i["rede_m"]), br(i["recalque_m"]), br(i["ligacoes"]), br(i["elevatorias"])] for i in itens])
grava("2027-cronograma-por-bacia.csv", ["bacia", "servico", "mes", "quantidade", "valor_estimado_rs"],
      [[c["bacia"], c["servico"], c["mes"], br(c["quantidade"]), br(c["valor"])] for c in cron])
grava("2027-logradouros-previstos.csv", ["bacia", "logradouro", "possivel_repeticao_de"],
      [[p["bacia"], p["logradouro"], p["possivel_repeticao_de"] or ""] for p in previstos])

print(f"Ano I: {len(itens)} itens ({len(pub)} públicos); rede total {soma(itens, 'rede_m')} m; fora do mapa {fora_mapa} m")
print(f"2027: {len(previstos)} logradouros ({len(dup)} possíveis repetições); {len(cron)} células de cronograma; rede {tot_rede_2027} m")
print("Bairros com rede:", len(por_bairro), "| sem bairro oficial:", sorted({i['bairro_informado'] for i in itens if not i['bairro']}))
