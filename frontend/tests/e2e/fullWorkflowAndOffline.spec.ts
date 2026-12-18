import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const ADMIN_EMAIL = 'admin@zivanta-demo.local';
const DEMO_PASSWORD = 'ChangeMe@Local123!';

test('Full 6-stage lifecycle (A01/A02/A11/A12), responsive layout, and axe-core accessibility check', async ({
  browser
}) => {
  test.setTimeout(90_000);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
  const page = await ctx.newPage();

  await page.goto('/');
  await page.fill('#login-email', ADMIN_EMAIL);
  await page.fill('#login-password', DEMO_PASSWORD);
  await page.click('button[type="submit"]');
  await expect(page.getByTestId('nav-pipeline')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('sync-status-pill')).toContainText('Synced', { timeout: 15_000 });

  // Accessibility scan on Dashboard
  const dashA11y = await new AxeBuilder({ page }).analyze();
  const severeDash = dashA11y.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
  expect(severeDash).toEqual([]);

  // 1. Create A02 fixture quote, issue, accept, convert to Work Order
  await page.getByTestId('nav-quotations').click();
  await page.getByTestId('new-quotation-btn').click();
  await page.getByTestId('quote-item-desc-0').fill('E2E Calibration Bench');
  await page.getByTestId('quote-item-qty-0').fill('2');
  await page.getByTestId('quote-item-rate-0').fill('450.00');
  await page.getByTestId('quote-item-gst-0').fill('18');
  await page.getByTestId('quote-sitevisit-input').fill('500.00');
  await expect(page.getByTestId('quote-live-total')).toHaveText('₹ 1562.00');
  await page.getByTestId('quote-save-draft-btn').click();

  await expect(page.getByTestId('quote-issue-btn')).toBeEnabled({ timeout: 15_000 });
  await page.getByTestId('quote-issue-btn').click();
  await page.getByTestId('confirm-dialog-accept').click();
  await expect(page.getByTestId('quote-accept-btn')).toBeVisible({ timeout: 15_000 });

  await page.getByTestId('quote-accept-btn').click();
  await expect(page.getByTestId('quote-convert-btn')).toBeVisible({ timeout: 15_000 });
  await page.getByTestId('quote-convert-btn').click();

  // Navigates to Work Orders
  await expect(page.getByText(/ZTSS\/WO\//).first()).toBeVisible({ timeout: 15_000 });

  // 2. Schedule a visit on Schedule tab
  await page.getByTestId('nav-schedule').click();
  await page.getByRole('button', { name: /Schedule Slot/i }).click();
  await page.getByPlaceholder('Client plant or Zivanta calibration bay').fill('Demo Lab Bay 1');
  await page.getByRole('button', { name: 'Create Schedule' }).click();
  await expect(page.getByText('Demo Lab Bay 1').first()).toBeVisible({ timeout: 15_000 });

  // 3. Back to Work Orders: A12 queue attachment offline, reconnect, complete with checklist
  await page.getByTestId('nav-workorders').click();
  await ctx.setOffline(true);
  const fileInput = page.locator('input[type="file"]');
  await fileInput.setInputFiles({
    name: 'offline-site-note.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4\n%Demo')
  });
  await expect(page.getByText(/QUEUED/)).toBeVisible({ timeout: 10_000 });

  await ctx.setOffline(false);
  await page.getByTestId('sync-status-pill').click();
  await expect(page.getByText('offline-site-note.pdf').first()).toBeVisible({ timeout: 15_000 });

  await page.getByRole('button', { name: /Record Completion/i }).click();
  await page.getByRole('button', { name: 'Save Completion Record' }).click();
  await expect(page.getByText(/Completion & verified checklist recorded/i)).toBeVisible({ timeout: 10_000 });

  // 4. Create Invoice Draft -> A11 Offline Finalize Block -> Online Finalize -> Payment -> PAID
  await page.getByRole('button', { name: /Prepare Invoice Draft/i }).click();
  await expect(page.getByText('DRAFT INV').first()).toBeVisible({ timeout: 15_000 });

  await ctx.setOffline(true);
  const finalizeBtn = page.getByRole('button', { name: /Finalize & Issue/i });
  await expect(finalizeBtn).toBeVisible();
  await finalizeBtn.click();
  await expect(page.getByText(/Online connection required/i)).toBeVisible();

  await ctx.setOffline(false);
  await page.getByTestId('sync-status-pill').click();
  await expect(page.getByTestId('sync-status-pill')).toContainText('Synced', { timeout: 15_000 });
  await finalizeBtn.click();
  await expect(page.getByText(/Invoice finalized cleanly as ZTSS\/INV\//i)).toBeVisible({ timeout: 15_000 });

  // Record & auto-allocate payment -> PAID
  await page.getByRole('button', { name: /Payments Ledger/i }).click();
  await page.getByRole('button', { name: /Record Payment/i }).click();
  await page.getByLabel('Amount (₹ INR)').fill('1562.00');
  const allocSelect = page.getByLabel('Auto-Allocate to Invoice (optional)');
  await expect(allocSelect.locator('option').nth(1)).toBeAttached({ timeout: 10_000 });
  const firstIssuedOption = await allocSelect.locator('option').nth(1).getAttribute('value');
  if (firstIssuedOption) {
    await allocSelect.selectOption(firstIssuedOption);
  }
  await page.getByRole('button', { name: 'Save Payment' }).click();
  await expect(page.getByText('Payment recorded cleanly.')).toBeVisible({ timeout: 15_000 });

  await page.getByRole('button', { name: /^Invoices/i }).click();
  await expect(page.getByText('PAID').first()).toBeVisible({ timeout: 15_000 });

  // 5. Verify 6-stage Pipeline shows Billed & PAID
  await page.getByTestId('nav-pipeline').click();
  await expect(page.getByRole('heading', { name: /6\. Billed \/ Payments/i })).toBeVisible();
  await expect(page.getByText('Settled').first()).toBeVisible({ timeout: 15_000 });

  // 6. Responsive horizontal overflow check across 360, 390, 768, 1024, 1440 px
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 820 });
    await page.waitForTimeout(150);
    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(hasHorizontalOverflow).toBe(false);
  }

  await ctx.close();
});
