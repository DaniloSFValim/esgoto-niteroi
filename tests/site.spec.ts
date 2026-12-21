import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

// O painel muda toda semana: os testes conferem a página contra o arquivo gravado, não contra números fixos.
const painel = JSON.parse(readFileSync(new URL('../public/dados/painel.json', import.meta.url), 'utf8'));
const br = (v: number, casas = 0) => new Intl.NumberFormat('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas }).format(v);

test('início: números do painel, frase do andamento e 2027', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Universalização do saneamento em Niterói');
  const kmFeito = `${br(painel.executado.rede_m / 1000, 1)} km`, kmProg = `${br(painel.previsto_programa.rede_m / 1000, 1)} km`;
  await expect(page.locator('#tubo')).toHaveAttribute('aria-label', new RegExp(`${kmFeito}.*${kmProg}`));
  await expect(page.locator('#carimbo')).toContainText('SECONSER');
  await expect(page.locator('#and-frase')).toContainText(kmFeito);
  await expect(page.locator('#and-nota a')).toHaveAttribute('href', painel.link);
  await expect(page.locator('#grafico-curva > svg')).toHaveAttribute('aria-label', /Executado|executado/);
  await expect(page.locator('#frase-2027')).toContainText('90,7 km');
  await expect(page.locator('#frase-2027')).toContainText('6.424 ligações');
  await expect(page.locator('body')).not.toContainText(/of[íi]cio|anexo/i);
  await expect(page.locator('.rodape')).toContainText('Desenvolvido por Danilo Valim');
  // o relatório em PDF fica só na página de números, não embaixo de cada parte do início
  await expect(page.locator('[data-relatorio]')).toHaveCount(0);
  await expect(page.locator('#ano2027 .parte__seguir a')).toHaveAttribute('href', '/numeros');
  await expect(page.locator('.rodape')).toContainText('Contrato de Concessão nº 09/97');
  await expect(page.locator('.rodape')).toContainText('ION, Empresa de Infraestrutura e Obras de Niterói');
  for (const arq of ['relatorio.pdf', ...['1m', '3m', '6m', '12m', 'inicio'].flatMap((p) => [`relatorio-${p}.pdf`, `relatorio-completo-${p}.pdf`])]) {
    const pdf = await page.request.get(`/${arq}`);
    expect(pdf.ok(), arq).toBeTruthy();
    expect((await pdf.body()).subarray(0, 4).toString()).toBe('%PDF');
  }
  const csv = await page.request.get('/dados/historico-diario.csv');
  expect((await csv.text()).startsWith('data,bacia,rede_acumulada_m')).toBeTruthy();
  await page.goto('/numeros');
  const rel = page.locator('[data-relatorio]');
  await expect(rel).toHaveCount(1);
  await expect(rel.locator('a.baixar-pdf')).toHaveAttribute('href', '/relatorio-completo-inicio.pdf');
  await rel.locator('select[name="periodo"]').selectOption('3m');
  await expect(rel.locator('a.baixar-pdf')).toHaveAttribute('href', '/relatorio-completo-3m.pdf');
  await rel.locator('select[name="tipo"]').selectOption('evolucao');
  await expect(rel.locator('a.baixar-pdf')).toHaveAttribute('href', '/relatorio-3m.pdf');
});

test('início: bacias mês a mês chegam ao total do painel', async ({ page }) => {
  await page.goto('/#andamento');
  await expect(page.locator('#corrida li')).toHaveCount(painel.por_bacia.length);
  const faixa = page.locator('#mes');
  await faixa.fill(await faixa.getAttribute('max') ?? '0');
  const total = painel.por_bacia.reduce((a: number, b: { rede_m: number }) => a + b.rede_m, 0);
  await expect(page.locator('#corrida')).toHaveAttribute('data-total', `${br(total / 1000, 1)} km`);
});

test('início: busca da rua mostra a situação e leva ao mapa', async ({ page }) => {
  await page.goto('/#rua');
  await page.getByLabel('Nome da rua').fill('mato grosso');
  await expect(page.locator('#achados li').first()).toContainText('Rua Mato Grosso');
  await expect(page.locator('#achados li').first()).toContainText('Rede instalada no primeiro ano');
  await expect(page).toHaveURL(/rua=mato\+grosso/);
  await expect(page.locator('#legenda-mapa')).toContainText('Executado', { timeout: 20_000 });
  const ver = page.locator('#achados li').first().getByRole('button', { name: 'Ver no mapa' });
  await ver.click();
  await expect(page.locator('#mapa')).toBeVisible();
  await expect(page.locator('.rua-card')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#rua')).toBeHidden();
  await page.getByRole('button', { name: /Voltar à lista/ }).click();
  await expect(page.locator('#rua')).toBeVisible();
  await expect(ver).toBeEnabled();
  await page.goto('/?rua=xyzxyz');
  await expect(page.locator('#busca-status')).toContainText('Nenhuma rua');
});

test('sem o arquivo do painel, a página continua com as planilhas', async ({ page }) => {
  await page.route('**/dados/painel.json', (r) => r.fulfill({ status: 404, body: '' }));
  await page.goto('/');
  await expect(page.locator('#tubo')).toHaveAttribute('aria-label', /41,4 km.*90,7 km/);
  await expect(page.locator('#andamento')).toBeHidden();
  await page.goto('/numeros');
  await expect(page.locator('#quadro tbody tr').first()).toContainText('41.402');
});

test('mapa mostra o traçado do projeto com a situação dos trechos', async ({ page }) => {
  await page.goto('/#mapa');
  await expect(page.locator('#legenda-mapa')).toContainText('Executado', { timeout: 20_000 });
  await expect(page.locator('#legenda-mapa')).toContainText('Previsto');
});

test('mapa: "Ver as ruas deste bairro" abre o cartão com as ruas e cada rua acende no mapa', async ({ page }) => {
  await page.goto('/#mapa');
  await expect(page.locator('#legenda-mapa')).toContainText('Executado', { timeout: 20_000 });
  await page.waitForTimeout(500);
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('ver-bairro', { detail: 'Engenhoca' })));
  const card = page.locator('.bairro-card');
  await expect(card).toBeVisible({ timeout: 15_000 });
  await expect(card.locator('h3')).toHaveText('Engenhoca');
  expect(await card.locator('li button').count()).toBeGreaterThan(3);
  await card.locator('li button').first().click();
  await expect(page.locator('.rua-card')).toBeVisible();
  await expect(card).toHaveCount(0);
  await page.locator('.rua-card__voltar').click();
  await expect(page.locator('.bairro-card')).toBeVisible();
  await page.locator('.bairro-card .rua-card__fechar').click();
  await expect(page.locator('.bairro-card')).toHaveCount(0);
});

test('mapa: passar o ponteiro mostra o que há embaixo', async ({ page, isMobile }) => {
  test.skip(isMobile, 'celular não tem ponteiro');
  await page.goto('/#mapa');
  await expect(page.locator('#legenda-mapa')).toContainText('Executado', { timeout: 20_000 });
  await page.waitForTimeout(3000);
  const caixa = (await page.locator('#mapa-tela canvas').boundingBox())!;
  // varre uma faixa do mapa até a dica aparecer
  for (let k = 0; k < 30 && !(await page.locator('.dica-mapa.visivel').count()); k++) {
    await page.mouse.move(caixa.x + caixa.width * (0.25 + k * 0.02), caixa.y + caixa.height * 0.45);
    await page.waitForTimeout(80);
  }
  await expect(page.locator('.dica-mapa.visivel strong')).not.toBeEmpty();
});

test('início: perto de mim resume a obra em volta', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: -22.9028, longitude: -43.0960 });
  await page.goto('/');
  await expect(page.locator('#legenda-mapa')).toContainText('Executado', { timeout: 20_000 });
  await page.getByRole('button', { name: 'Perto de mim' }).first().click();
  await expect(page.locator('.maplibregl-popup-content')).toContainText('500 m', { timeout: 15_000 });
});

test('início em partes: o menu mostra uma parte por vez e o Voltar funciona', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#mapa')).toBeVisible();
  await expect(page.locator('#andamento')).toBeHidden();
  await page.locator('.topo__nav a[href="#andamento"]').click();
  await expect(page.locator('#andamento')).toBeVisible();
  await expect(page.locator('#mapa')).toBeHidden();
  await expect(page.locator('.topo__nav a[href="#andamento"]')).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('#andamento .capa__legenda')).toContainText('Foto:');
  await page.goBack();
  await expect(page.locator('#mapa')).toBeVisible();
  // as partes escondidas não podem esticar a página (vão em branco abaixo da parte aberta)
  for (const id of ['rua', 'mapa', 'ano2027', 'andamento']) {
    await page.evaluate((i) => { location.hash = i; }, id);
    await expect(page.locator(`#${id}`)).toBeVisible();
    await expect.poll(() => page.evaluate((i) => document.documentElement.scrollHeight - document.getElementById(i)!.offsetHeight, id)).toBeLessThan(1300);
  }
  await page.goto('/?rua=mato+grosso');
  await expect(page.locator('#rua')).toBeVisible();
});

test('2027: calendário por bacia leva à ficha da bacia no mapa', async ({ page }) => {
  await page.goto('/#ano2027');
  await expect(page.locator('#legenda-mapa [data-km="executado"]')).toContainText('km', { timeout: 30000 });
  const linhas = page.locator('#bacias-2027 tbody tr');
  await expect(linhas).toHaveCount(6);
  await expect(linhas.first()).toContainText('Barreto');
  await expect(linhas.first()).toContainText('de janeiro a setembro');
  await page.locator('#bacias-2027 [data-bacia="Toque Toque"]').click();
  const ficha = page.locator('#ficha-bacia');
  await expect(ficha).toBeVisible();
  await expect(ficha).toContainText('Bacia Toque-Toque');
  await expect(ficha).toContainText('de agosto a dezembro');
  await expect(ficha.getByRole('link', { name: 'Ver todas' })).toHaveAttribute('href', /lista=2027&bacia=Toque%20Toque/);
  await expect(page).toHaveURL(/mapa=bacia/);
});

test('mapa: filtros combinados, comunidades e estado no link', async ({ page, isMobile }) => {
  await page.goto('/');
  const leg = page.locator('#legenda-mapa');
  const exec = leg.locator('[data-km="executado"]');
  await expect(exec).toHaveText(/km/, { timeout: 20_000 });
  await expect(leg.locator('#medido')).toContainText('Medido na obra');
  const total = await exec.textContent();
  if (isMobile) {
    await page.getByRole('button', { name: /^Filtros do mapa/ }).click();
    await expect(page.locator('.abertura')).toHaveClass(/filtros-abertos/);
  }
  const ir = page.getByLabel('Ir para bacia, bairro ou comunidade');
  await ir.selectOption('bacia:Sapê');
  await expect(exec).not.toHaveText(total!);
  await expect(page).toHaveURL(/mapa=bacia%3ASap/);
  // situação liga e desliga pela própria legenda
  const prev = leg.locator('button.sit[data-sit="previsto"]');
  await prev.click();
  await expect(prev).toHaveAttribute('aria-pressed', 'false');
  await expect(page).toHaveURL(/sit=executado%2Candamento/);
  // só a obra em comunidades: liga a camada e lista as comunidades com km
  // na folha do celular a rolagem é da própria folha
  await leg.locator('[data-so-com]').evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await leg.getByRole('button', { name: 'Só a obra em comunidades' }).click();
  await expect(leg.getByRole('button', { name: 'Comunidades', exact: true })).toHaveCount(0);
  await expect(page).toHaveURL(/com=1/);
  await expect(leg.locator('#onde-km')).toContainText('em comunidades da bacia Sapê');
  await expect(leg.locator('#com-ranking li').first()).toBeVisible();
  await ir.selectOption('bairro:Icaraí');
  await ir.selectOption('comunidade:Morro do Estado');
  await expect(leg.locator('#onde-km')).toContainText('Morro do Estado');
  // o link guarda o estado
  await page.reload();
  await expect(page.getByLabel('Ir para bacia, bairro ou comunidade')).toHaveValue('comunidade:Morro do Estado', { timeout: 20_000 });
  await expect(page.locator('#legenda-mapa button.sit[data-sit="previsto"]')).toHaveAttribute('aria-pressed', 'false');
});

test('números: quadro de quantidades e 2027', async ({ page }) => {
  await page.goto('/numeros');
  const rede = page.locator('#quadro tbody tr').first();
  await expect(rede).toContainText('41.402');
  await expect(rede).toContainText('90.741');
  await expect(rede).toContainText('132.143');
  await expect(page.locator('#quadro')).toContainText('3.849');
  await expect(page.locator('#quadro')).toContainText('6.424');
  await expect(page.locator('#tabela-bacias-2027 tfoot')).toContainText('R$ 122,0 mi');
});

test('números: andamento do painel', async ({ page }) => {
  await page.goto('/numeros');
  const regua = page.locator('#regua tbody tr');
  await expect(regua).toHaveCount(4);
  await expect(regua.first()).toContainText(br(painel.executado.rede_m));
  await expect(regua.first()).toContainText(br(painel.previsto_programa.rede_m));
  await expect(regua.first()).toContainText(`${br((painel.executado.rede_m / painel.previsto_programa.rede_m) * 100, 1)}%`);
  await expect(page.locator('#tabela-bacias-painel tbody tr')).toHaveCount(painel.por_bacia.length);
  const totalBacias = painel.por_bacia.reduce((a: number, b: { rede_m: number }) => a + b.rede_m, 0);
  await expect(page.locator('#tabela-bacias-painel tfoot')).toContainText(br(totalBacias));
});

test('cartão da rua gera uma imagem para compartilhar', async ({ page }, info) => {
  test.skip(info.project.name === 'celular', 'no celular abre o menu de compartilhar do sistema');
  await page.goto('/numeros?q=mato+grosso');
  const download = page.waitForEvent('download');
  await page.locator('#tabela-ruas button.partilhar').first().click();
  const arq = await download;
  expect(arq.suggestedFilename()).toMatch(/^esgoto-.*mato-grosso.*\.png$/);
});

test('busca de rua fica no endereço e o link abre filtrado', async ({ page }) => {
  await page.goto('/numeros');
  await page.getByLabel('Nome da rua, bairro ou comunidade').fill('mato grosso');
  await expect(page.locator('#ruas-contagem')).toHaveText('1 item executado no primeiro ano.');
  await expect(page).toHaveURL(/q=mato\+grosso/);
  await page.getByRole('radio', { name: 'Previstos para 2027' }).click();
  await expect(page.locator('#ruas-contagem')).toContainText('2 logradouros previstos');
  await page.goto('/numeros?lista=2027&q=mato+grosso');
  await expect(page.locator('#ruas-contagem')).toContainText('2 logradouros previstos');
  await expect(page.getByRole('radio', { name: 'Previstos para 2027' })).toHaveAttribute('aria-checked', 'true');
});

test('ordena a lista de ruas pela rede', async ({ page }) => {
  await page.goto('/numeros');
  await page.locator('#tabela-ruas').getByRole('button', { name: 'Rede' }).click();
  await expect(page.locator('#tabela-ruas th[aria-sort="descending"]')).toContainText('Rede');
  await expect(page.locator('#tabela-ruas tbody tr').first()).toContainText('Comunidades');
  await expect(page).toHaveURL(/ordem=rede&desc=1/);
});

test('números: bairros e estações de tratamento', async ({ page }) => {
  await page.goto('/numeros');
  await expect(page.locator('#ranking-bairros li').first()).toContainText('Sapê');
  await expect(page.locator('#ranking-bairros li').first()).toContainText('5,11 km');
  await expect(page.locator('#lista-etes li')).toHaveCount(9);
  await expect(page.locator('#lista-etes')).toContainText('1.350 l/s');
});

test('troca o serviço do cronograma de 2027', async ({ page }) => {
  await page.goto('/numeros');
  await page.getByRole('radio', { name: 'Ligações' }).click();
  await expect(page.locator('#grafico-mensal figcaption')).toContainText('6.424 ligações no ano');
  await expect(page).toHaveURL(/servico=ligacoes/);
});

for (const pagina of ['/', '/numeros']) {
  test(`cabe na tela sem rolagem lateral: ${pagina}`, async ({ page }) => {
    await page.goto(pagina);
    const larg = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(larg).toBeLessThanOrEqual(0);
  });
}

for (const [pagina, esquema] of [['/', 'light'], ['/', 'dark'], ['/numeros', 'light'], ['/numeros', 'dark']] as const) {
  test(`acessibilidade (axe, WCAG 2 AA): ${pagina}, modo ${esquema === 'light' ? 'claro' : 'escuro'}`, async ({ page }) => {
    // o contraste vale para o estado final: as entradas ao rolar (opacidade) ficam desligadas
    await page.emulateMedia({ colorScheme: esquema, reducedMotion: 'reduce' });
    await page.goto(pagina === '/' ? '/?rua=mato+grosso' : pagina);
    await expect(page.locator(pagina === '/' ? '#achados li' : '#ranking-bairros li').first()).toBeVisible();
    // no início, cada parte é conferida aberta (as outras ficam fora da tela)
    for (const parte of pagina === '/' ? ['rua', 'mapa', 'andamento', 'ano2027'] : ['']) {
      if (parte) { await page.evaluate((p) => { location.hash = p; }, parte); await expect(page.locator(`#${parte}`)).toBeVisible(); }
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).exclude('.maplibregl-canvas').analyze();
      expect(r.violations.map((v) => `${parte}: ${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
    }
  });
}
