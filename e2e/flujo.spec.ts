import { expect, test } from '@playwright/test';

test('login → retiro con destinatario → comprobante → informe por destinatario', async ({ page }) => {
  await page.goto('/');
  // Login
  await page.getByLabel('Usuario').fill('esandoval');
  await page.getByLabel('Contraseña').fill('demo1234');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page.getByRole('heading', { name: /Hola, Ernesto/ })).toBeVisible();

  // Retiro: busca un insumo, intenta confirmar sin destinatario (debe avisar), elige destinatario y confirma
  await page.getByRole('link', { name: /Retirar material/ }).click();
  await page.getByLabel('Buscar insumo').fill('lila 2');
  await page.getByRole('button', { name: /TUBO LILA 2 ML/ }).click();
  await page.getByLabel(/Cantidad de TUBO LILA 2 ML/).fill('25');
  await expect(page.getByText(/Lote .* × 25/)).toBeVisible(); // reparto FEFO visible
  await page.getByRole('button', { name: 'Confirmar retiro' }).click();
  await expect(page.getByText('Seleccione el servicio o establecimiento que recibe el material.')).toBeVisible();
  await page.locator('#destino').selectOption({ label: 'Urgencia' });
  await page.getByRole('button', { name: 'Confirmar retiro' }).click();

  // Comprobante con firmas
  await expect(page.getByRole('heading', { name: /N° R-\d{4}-\d{5}/ })).toBeVisible();
  await expect(page.getByText('Recibe conforme')).toBeVisible();
  await expect(page.getByText('Ernesto Sandoval')).toBeVisible();

  // Un Usuario no ve Informes: sale y entra la Administradora
  await page.getByRole('button', { name: /esandoval/ }).click();
  await page.getByRole('menuitem', { name: 'Cerrar sesión' }).click();
  await page.getByLabel('Usuario').fill('yobreque');
  await page.getByLabel('Contraseña').fill('demo1234');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await page.goto('/#/informes');
  await expect(page.getByRole('heading', { name: 'Material entregado por destinatario' })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Urgencia' })).toBeVisible();

  // Exportación a Excel
  const descarga = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Excel' }).click();
  expect((await descarga).suggestedFilename()).toMatch(/\.xlsx$/);
});

test('un Usuario no puede entrar a Administración', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Usuario').fill('ksoto');
  await page.getByLabel('Contraseña').fill('demo1234');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await page.goto('/#/admin');
  await expect(page.getByText('No tiene permiso para ver esta sección')).toBeVisible();
});
