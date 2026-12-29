import { expect, test } from '@playwright/test';

const ADMIN_EMAIL = 'admin@zivanta-demo.local';
const DEMO_PASSWORD = 'ChangeMe@Local123!';

test('Purchases module: record GST and Non-GST company purchases, upload bill files, filter & view bill', async ({
  browser
}) => {
  test.setTimeout(90_000);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();

  await page.goto('/');
  await page.fill('#login-email', ADMIN_EMAIL);
  await page.fill('#login-password', DEMO_PASSWORD);
  await page.click('button[type="submit"]');
  await expect(page.getByTestId('nav-purchases')).toBeVisible({ timeout: 25_000 });
  await page.getByTestId('nav-purchases').click();
  await expect(page.getByTestId('new-purchase-btn')).toBeVisible({ timeout: 20_000 });

  // 1. Create a GST Purchase with an uploaded PNG bill
  const uniqueSuffix = Date.now().toString().slice(-6);
  const tinyPng = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64'
  );
  await page.getByTestId('new-purchase-btn').click();
  await page.getByTestId('purchase-billtype-gst').click();
  await page.getByTestId('purchase-vendor-input').fill(`Fluke India ${uniqueSuffix}`);
  await page.getByTestId('purchase-billno-input').fill(`FK-${uniqueSuffix}`);
  await page.getByTestId('purchase-gstin-input').fill('07ABCDE1234F1Z5');
  await page.getByTestId('purchase-amount-input').fill('10000');
  await page.getByTestId('purchase-gstrate-select').selectOption('18');
  await page.getByTestId('purchase-description-input').fill('Master Pressure Calibrator');
  await expect(page.getByTestId('purchase-live-total')).toHaveText('₹ 11,800.00');

  await page.getByTestId('purchase-bill-file-input').setInputFiles({
    name: `gst-bill-${uniqueSuffix}.png`,
    mimeType: 'image/png',
    buffer: tinyPng
  });
  await page.getByTestId('save-purchase-btn').click();

  await expect(page.getByText(`Fluke India ${uniqueSuffix}`).first()).toBeVisible({ timeout: 25_000 });
  await expect(page.getByText(`gst-bill-${uniqueSuffix}.png`).first()).toBeVisible({ timeout: 15_000 });

  // Verify the uploaded bill URL actually serves 200 OK image/png
  const billHref = await page
    .locator(`[data-testid^="view-bill-"]`)
    .first()
    .getAttribute('href');
  expect(billHref).toBeTruthy();
  const billRes = await page.request.get(billHref!);
  expect(billRes.status()).toBe(200);
  expect(billRes.headers()['content-type']).toContain('image/png');

  // 2. Create a Non-GST Purchase with a PDF bill
  const minimalPdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n', 'utf-8');
  await page.getByTestId('new-purchase-btn').click();
  await page.getByTestId('purchase-billtype-nongst').click();
  await page.getByTestId('purchase-vendor-input').fill(`Local Hardware ${uniqueSuffix}`);
  await page.getByTestId('purchase-billno-input').fill(`CM-${uniqueSuffix}`);
  await page.getByTestId('purchase-amount-input').fill('1250');
  await page.getByTestId('purchase-description-input').fill('Spares and Fitting Kit');
  await expect(page.getByTestId('purchase-live-total')).toHaveText('₹ 1,250.00');

  await page.getByTestId('purchase-bill-file-input').setInputFiles({
    name: `nongst-bill-${uniqueSuffix}.pdf`,
    mimeType: 'application/pdf',
    buffer: minimalPdf
  });
  await page.getByTestId('save-purchase-btn').click();

  await expect(page.getByText(`Local Hardware ${uniqueSuffix}`).first()).toBeVisible({ timeout: 25_000 });
  await expect(page.getByText(`nongst-bill-${uniqueSuffix}.pdf`).first()).toBeVisible({ timeout: 15_000 });

  // 3. Filter Non-GST bills only and verify mobile 390px zero horizontal overflow
  await page.getByTestId('purchase-type-filter').selectOption('NON_GST');
  await expect(page.getByText(`Local Hardware ${uniqueSuffix}`).first()).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(`Fluke India ${uniqueSuffix}`)).toHaveCount(0);

  await page.setViewportSize({ width: 390, height: 844 });
  const hasOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth
  );
  expect(hasOverflow).toBe(false);

  await ctx.close();
});
