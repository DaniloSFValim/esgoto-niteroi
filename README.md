# Esgoto em Niterói: universalização da Águas de Niterói

Página pública de divulgação e acompanhamento da universalização do esgotamento
sanitário em Niterói, publicada pela SECONSER com os dados que a concessionária
envia por ofício.

- **Primeiro ano:** rede, ligações, elevatórias, recalque e valor estimado; as 6
  regiões priorizadas; mapa por bairro (círculos proporcionais aos metros de rede).
- **2027:** cronograma físico e financeiro por bacia e mês, com escolha do serviço.
- **Previsto e realizado:** rede acumulada em 2027; a linha do realizado aparece
  quando houver relatório de execução.
- **Procure sua rua:** busca nos logradouros executados e previstos.
- **Dados abertos:** CSV, JSON e GeoJSON em `/dados/`.

## Por que não tem banco de dados

Os dados mudam só quando chega um ofício novo, e ninguém edita pela página. Um
JSON gerado das planilhas basta: a página é estática, sem login, sem servidor e
sem custo no plano gratuito do Cloudflare Pages. Um banco (D1) só passa a fazer
sentido se a página receber dados do público, como cadastro de e-mails para
avisos, ou se a SECONSER quiser editar os dados por formulário.

## Atualizar os dados (novo ofício)

1. Copie as planilhas novas para `dados-fonte/` (mesmos nomes, ou ajuste o script).
2. Para o realizado de 2027, preencha `realizado_2027` em `scripts/gerar_dados.py`
   com `{"mes": "2027-01", "rede_m": 4100}` por mês informado.
3. Atualize `RELATORIO` (número e data do ofício) no mesmo script.
4. Rode `npm run dados` (requer Python 3 com `openpyxl`). O script confere os
   totais com o resumo da planilha e para se não baterem.
5. Rode `npm run build` e publique a pasta `dist/`.

## Publicar no Cloudflare Pages

**Sem Git (arrastar e soltar):** Cloudflare > Workers & Pages > Create > Pages >
Upload assets, dê um nome ao projeto (ex.: `esgoto-niteroi`) e envie a pasta
`dist/` ou o `.zip` dela. Para atualizar, crie uma nova implantação no mesmo projeto.

**Com Git:** conecte este repositório. Build command `npm run build`, output
directory `dist`, variável `NODE_VERSION=22`.

**Endereço próprio:** em Custom domains, aponte um subdomínio (ex.:
`esgoto.niteroi.rj.gov.br`), o que depende da área de TI que administra o DNS.

## Desenvolvimento

```bash
npm install
npm run dev
```

Vite + TypeScript, sem framework. Mapa em MapLibre GL com os limites oficiais de
bairros (sem mapa-base de terceiros). Fonte Public Sans.

## Licença

Código: AGPL-3.0. Dados e textos: CC BY 4.0. Fonte dos dados: Águas de Niterói,
Ofício DIR nº 568/2026. Limites de bairros: Prefeitura de Niterói.
