import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('mostra os números da concessionária', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Rede de esgoto em Niterói');
  await expect(page.locator('#tubo')).toHaveAttribute('aria-label', /41,4 km.*90,7 km/);
  await expect(page.locator('#carimbo')).toContainText('SECONSER');
  await expect(page.locator('body')).not.toContainText(/of[íi]cio|anexo/i);
  await expect(page.locator('.rodape')).toContainText('Desenvolvido por Danilo Valim');
  const rede = page.locator('#quadro tbody tr').first();
  await expect(rede).toContainText('41.402');
  await expect(rede).toContainText('90.741');
  await expect(rede).toContainText('132.143');
  await expect(page.locator('#quadro')).toContainText('3.849');
  await expect(page.locator('#quadro')).toContainText('6.424');
  await expect(page.locator('#tabela-bacias-2027 tfoot')).toContainText('R$ 122,0 mi');
});

test('busca de rua fica no endereço e o link abre filtrado', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Nome da rua, bairro ou comunidade').fill('mato grosso');
  await expect(page.locator('#ruas-contagem')).toHaveText('1 item executado no primeiro ano.');
  await expect(page).toHaveURL(/q=mato\+grosso/);
  await page.getByRole('radio', { name: 'Previstos para 2027' }).click();
  await expect(page.locator('#ruas-contagem')).toContainText('2 logradouros previstos');
  await page.goto('/?lista=2027&q=mato+grosso');
  await expect(page.locator('#ruas-contagem')).toContainText('2 logradouros previstos');
  await expect(page.getByRole('radio', { name: 'Previstos para 2027' })).toHaveAttribute('aria-checked', 'true');
});

test('ordena a lista de ruas pela rede', async ({ page }) => {
  await page.goto('/');
  await page.locator('#tabela-ruas').getByRole('button', { name: 'Rede' }).click();
  await expect(page.locator('#tabela-ruas th[aria-sort="descending"]')).toContainText('Rede');
  await expect(page.locator('#tabela-ruas tbody tr').first()).toContainText('Comunidades');
  await expect(page).toHaveURL(/ordem=rede&desc=1/);
});

test('mapa: bairro da lista abre o resumo e leva às ruas do bairro', async ({ page }) => {
  await page.goto('/');
  await page.locator('#ranking-bairros').getByRole('button', { name: /Sapê/ }).click();
  const popup = page.locator('.maplibregl-popup-content');
  await expect(popup).toContainText('5.114 m de rede');
  await popup.getByRole('button', { name: 'Ver as ruas deste bairro' }).click();
  await expect(page.locator('#filtro-bairro')).toContainText('Bairro: Sapê');
  await expect(page).toHaveURL(/bairro=Sap/);
  await page.locator('#filtro-bairro').getByRole('button').click();
  await expect(page.locator('#filtro-bairro')).toBeHidden();
});

test('mapa: estações de tratamento na lista abrem o resumo', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#lista-etes li')).toHaveCount(9);
  await page.locator('#lista-etes').getByRole('button', { name: /ETE Icaraí/ }).click();
  await expect(page.locator('.maplibregl-popup-content')).toContainText('1.350 l/s');
});

test('troca o serviço do cronograma de 2027', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('radio', { name: 'Ligações' }).click();
  await expect(page.locator('#grafico-mensal figcaption')).toContainText('6.424 ligações no ano');
  await expect(page).toHaveURL(/servico=ligacoes/);
});

test('cabe na tela sem rolagem lateral', async ({ page }) => {
  await page.goto('/');
  const larg = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(larg).toBeLessThanOrEqual(0);
});

for (const esquema of ['light', 'dark'] as const) {
  test(`acessibilidade (axe, WCAG 2 AA), modo ${esquema === 'light' ? 'claro' : 'escuro'}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: esquema });
    await page.goto('/');
    await expect(page.locator('#ranking-bairros li').first()).toBeVisible();
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).exclude('.maplibregl-canvas').analyze();
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
  });
}
