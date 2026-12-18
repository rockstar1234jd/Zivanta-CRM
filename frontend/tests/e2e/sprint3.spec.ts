import { expect, test } from '@playwright/test';

const ADMIN_EMAIL = 'admin@zivanta-demo.local';
const DEMO_PASSWORD = 'ChangeMe@Local123!';

test('Sprint 3 Quotation builder: A02 fixture offline draft, Draft PDF, offline issue block, sync, official issue & revise', async ({
  browser
}) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
  const page = await ctx.newPage();

  await page.goto('/');
  await page.fill('#login-email', ADMIN_EMAIL);
  await page.fill('#login-password', DEMO_PASSWORD);
  await page.click('button[type="submit"]');
  await expect(page.getByTestId('nav-quotations')).toBeVisible({ timeout: 15_000 });

  // Wait for initial sync to populate seeded clients
  await expect(page.getByTestId('sync-status-pill')).toContainText('Synced', { timeout: 15_000 });
  await page.getByTestId('nav-quotations').click();
  await expect(page.getByTestId('new-quotation-btn')).toBeVisible();

  // Go offline, create A02 fixture quotation draft
  await ctx.setOffline(true);
  await page.getByTestId('new-quotation-btn').click();
  await page.getByTestId('quote-item-desc-0').fill('Pressure Gauge');
  await page.getByTestId('quote-item-qty-0').fill('2');
  await page.getByTestId('quote-item-rate-0').fill('450.00');
  await page.getByTestId('quote-item-gst-0').fill('18');
  await page.getByTestId('quote-sitevisit-input').fill('500.00');

  await expect(page.getByTestId('quote-live-total')).toHaveText('₹ 1562.00');
  await page.getByTestId('quote-save-draft-btn').click();

  await expect(page.getByTestId('quotation-detail-view')).toBeVisible();
  await expect(page.getByText('₹ 1562.00').first()).toBeVisible();

  // A11: Official issue button is disabled offline
  await expect(page.getByTestId('quote-issue-btn')).toBeDisabled();

  // A04: Offline Draft PDF downloads cleanly
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId('quote-download-pdf-btn').click()
  ]);
  expect(download.suggestedFilename()).toMatch(/^DRAFT-.*\.pdf$/);

  // Reconnect -> Sync -> Issue Official Quote -> Revise
  await ctx.setOffline(false);
  await page.getByTestId('sync-status-pill').click();
  await expect(page.getByTestId('quote-issue-btn')).toBeEnabled({ timeout: 15_000 });

  await page.getByTestId('quote-issue-btn').click();
  await page.getByTestId('confirm-dialog-accept').click();

  await expect(page.getByText(/ZTSS\/\d{2}-\d{2}\/\d+/).first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('quote-accept-btn')).toBeVisible();

  // Revise SENT quotation -> creates Rev 2 DRAFT
  await page.getByTestId('quote-revise-btn').click();
  await expect(page.getByText(/Rev 2/)).toBeVisible({ timeout: 15_000 });

  await ctx.close();
});
