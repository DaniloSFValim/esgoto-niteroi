# Esgoto em Niterói: universalização da Águas de Niterói

Página pública de divulgação e acompanhamento da universalização do esgotamento
sanitário em Niterói, publicada pela SECONSER com os dados que a concessionária
envia.

- **Primeiro ano:** rede, ligações, elevatórias, recalque e valor estimado; as 6
  regiões priorizadas; mapa por bairro (círculos proporcionais aos metros de rede).
- **2027:** cronograma físico e financeiro por bacia e mês, com escolha do serviço.
- **Previsto e realizado:** rede acumulada em 2027; a linha do realizado aparece
  quando houver relatório de execução.
- **Procure sua rua:** busca nos logradouros executados e previstos.
- **Dados abertos:** CSV, JSON e GeoJSON em `/dados/`.

## Por que não tem banco de dados

Os dados mudam só quando chegam planilhas novas, e ninguém edita pela página. Um
JSON gerado das planilhas basta: a página é estática, sem login, sem servidor e
sem custo no plano gratuito do Cloudflare Pages. Um banco (D1) só passa a fazer
sentido se a página receber dados do público, como cadastro de e-mails para
avisos, ou se a SECONSER quiser editar os dados por formulário.

## Andamento automático (painel da concessionária)

A seção "Andamento da obra" e a linha de esgoto da abertura vêm do painel público
(Power BI) da Águas de Niterói. `scripts/ler_painel.py` (só Python padrão) faz a
mesma consulta que o navegador faz ao abrir o painel e grava
`public/dados/painel.json` e `painel-rede-mensal.csv`. A rotina
`.github/workflows/atualizar-painel.yml` roda todo dia às 9h30 (Brasília): se os
números mudaram, passam na conferência do script e nos testes, ela grava na main e o
Cloudflare publica. O painel não tem API documentada; se ele mudar, a rotina falha,
o GitHub avisa e o site fica com os últimos dados. Para rodar na mão:
`python3 -I scripts/ler_painel.py`, ou "Run workflow" na aba Actions.

## Atualizar os dados das planilhas

1. Copie as planilhas novas para `dados-fonte/` (mesmos nomes, ou ajuste o script).
2. Para o realizado de 2027, preencha `realizado_2027` em `scripts/gerar_dados.py`
   com `{"mes": "2027-01", "rede_m": 4100}` por mês informado.
3. Atualize `gerado_em` em `RELATORIO` no mesmo script.
4. Rode `npm run dados` (requer Python 3 com `openpyxl`). O script confere os
   totais com o resumo da planilha e para se não baterem.
5. Rode `npm run imagem` e faça commit; o Cloudflare publica sozinho.

## Publicar no Cloudflare

O site é publicado como **Worker com Static Assets** (o caminho que a Cloudflare
recomenda hoje para sites estáticos novos), configurado em `wrangler.jsonc`.

1. Cloudflare > Workers & Pages > Create > Import a repository, escolha
   `esgoto-niteroi` e autorize o GitHub.
2. Build command: `npm run build`. Deploy command: `npx wrangler deploy` (padrão).
   O `wrangler.jsonc` também roda `npm run build` antes de publicar, então o site
   é gerado mesmo se o campo de build do painel ficar vazio.
3. Em Settings > Variables, adicione a variável de build `SITE_URL` com o endereço
   final (ex.: `https://esgoto-niteroi.<sua-conta>.workers.dev` ou o domínio da
   Prefeitura). Ela entra na imagem de compartilhamento.
4. A cada push na `main` o site é publicado sozinho; cada PR ganha um endereço de
   prévia. Em Settings > Builds > Base de Prévias, o comando de preview é
   `npx wrangler preview` (prévias do Workers, em beta). Com `versions upload` ali, o
   build falha com "The name in your wrangler.jsonc file must match the name of your Worker". Se um build falhar, o log fica em Workers & Pages > esgoto-niteroi >
   Deployments (o GitHub mostra só o resultado, não o log).

**Endereço próprio:** em Settings > Domains & Routes, adicione um domínio. Um
subdomínio de `niteroi.rj.gov.br` depende da TI que administra o DNS.

**Sem Git:** `npm run build` e envie a pasta `dist/` em Workers & Pages > Create >
Pages > Upload assets.

## Desenvolvimento

```bash
npm install
npm run dev        # site local
npm run dados      # regera public/dados a partir das planilhas
python3 -I scripts/gerar_rede.py  # rede existente e ETEs (shapefiles em dados-fonte/; pip install pyshp pyproj shapely)
npm run imagem     # regera public/og.png (imagem de compartilhamento)
npm test           # testes no navegador: computador, celular, acessibilidade
```

O GitHub Actions confere em cada PR que os dados batem com as planilhas, os tipos,
o build e os testes no navegador (incluindo acessibilidade WCAG 2 AA nos modos
claro e escuro).

### Recursos

- Links compartilháveis: busca, lista, bacia, bairro, ordem e serviço ficam no endereço
  (ex.: `/?lista=2027&q=mato+grosso`).
- No mapa, "Ver as ruas deste bairro" filtra a lista pelo bairro.
- Tabela de ruas ordenável por qualquer coluna.
- Modo escuro automático, com cores validadas para daltonismo e contraste.
- Imagem de compartilhamento para WhatsApp e redes sociais.

Vite + TypeScript, sem framework. Mapa em MapLibre GL com os limites oficiais de
bairros (sem mapa-base de terceiros). Fonte Public Sans.

## Licença

Código: AGPL-3.0. Dados e textos: CC BY 4.0. Fonte dos dados: Águas de Niterói.
Limites de bairros: Prefeitura de Niterói.
