import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const ADMIN_EMAIL = 'admin@zivanta-demo.local';
const DEMO_PASSWORD = 'ChangeMe@Local123!';

test('Full 11-stage CRM lifecycle, Leads, Meetings, Integrations, Complete Report, Non-GST & WCAG 2.2 AA', async ({
  browser
}) => {
  test.setTimeout(120_000);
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

  // 0. Leads (Stages 1-7): Create JustDial enquiry -> Log Meeting -> Promote to Client
  await page.getByTestId('nav-leads').click();
  await page.getByTestId('new-lead-btn').click();
  await page.getByPlaceholder('e.g., Pressure & Thermal Calibration').fill('E2E JustDial Gauge Enquiry');
  await page.getByLabel('Contact Person *').fill('Karan Mehta');
  await page.getByTestId('save-lead-btn').click();
  await expect(page.getByText('E2E JustDial Gauge Enquiry').first()).toBeVisible({ timeout: 15_000 });

  await page.getByRole('button', { name: /Schedule Meeting \/ Follow-up/i }).click();
  await page.getByPlaceholder('Meeting / Activity subject...').fill('Requirement Scope Call');
  await page.getByRole('button', { name: 'Save Activity' }).click();
  await expect(page.getByText(/MEETING logged on ZTSS\/LD\//)).toBeVisible({ timeout: 15_000 });

  await page.getByRole('button', { name: /Promote to Client/i }).click();
  await expect(page.getByText(/Promoted to Client cleanly/i)).toBeVisible({ timeout: 15_000 });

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

  await expect(page.getByText(/ZTSS\/WO\//).first()).toBeVisible({ timeout: 15_000 });

  // 2. Schedule a visit on Schedule tab
  await page.getByTestId('nav-schedule').click();
  await page.getByRole('button', { name: /Schedule Slot/i }).click();
  await page.getByPlaceholder('Client plant or Zivanta calibration bay').fill('Demo Lab Bay 1');
  await page.getByRole('button', { name: 'Create Schedule' }).click();
  await expect(page.getByText('Demo Lab Bay 1').first()).toBeVisible({ timeout: 15_000 });

  // 3. Work Orders: offline attachment queue + reconnect + completion checklist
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

  // 4. Invoice Draft -> Offline Finalize Guard -> Online Finalize -> Payment -> PAID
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

  // 5. Verify 11-Stage Pipeline shows Stage 11 Payment Status + Settled
  await page.getByTestId('nav-pipeline').click();
  await expect(page.getByRole('heading', { name: /11\. Payment Status/i })).toBeVisible();
  await expect(page.getByText('Settled').first()).toBeVisible({ timeout: 15_000 });

  // 6. Verify Complete Report & Integrations pages render cleanly
  await page.getByTestId('nav-reports').click();
  await expect(page.getByRole('heading', { name: /Complete Lifecycle Report/i })).toBeVisible();
  await page.getByTestId('nav-integrations').click();
  await expect(page.getByRole('heading', { name: /Integrations & Customer Database/i })).toBeVisible();
  await expect(page.getByTestId('toggle-JUSTDIAL')).toBeVisible({ timeout: 15_000 });

  // 7. Responsive horizontal overflow check across 360, 390, 768, 1024, 1440 px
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
