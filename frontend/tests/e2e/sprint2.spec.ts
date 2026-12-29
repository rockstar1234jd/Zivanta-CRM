import { expect, test, type Page } from '@playwright/test';

const DEMO_PASSWORD = 'ChangeMe@Local123!';

async function signIn(page: Page, email: string) {
  await page.goto('/');
  await page.fill('#login-email', email);
  await page.fill('#login-password', DEMO_PASSWORD);
  await page.click('button[type="submit"]');
  await expect(page.getByText(/Active Clients/i)).toBeVisible({ timeout: 15_000 });
}

test('Sprint 2 Responsive layout across 360, 390, 768, 1024, and 1440 px', async ({ page }) => {
  await signIn(page, 'admin@zivanta-demo.local');

  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(hasOverflow, `Horizontal overflow at width ${width}px`).toBe(false);
  }

  // Verify Financial Highlights sit above Welcome/Operational KPIs on mobile (390px)
  await page.setViewportSize({ width: 390, height: 844 });
  const finBox = await page.getByTestId('dashboard-financial-highlights').boundingBox();
  const opsBox = await page.getByText(/Active Clients/i).boundingBox();
  expect(finBox).not.toBeNull();
  expect(opsBox).not.toBeNull();
  expect(finBox!.y).toBeLessThan(opsBox!.y);
});

test('Sprint 2 Multi-role RBAC, multi-contact/address validation, timeline, settings & logout isolation', async ({
  browser
}) => {
  test.setTimeout(90_000);
  // 1. OPERATIONS user sees read-only Clients (no New Client / Edit / Archive)
  const opsCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const opsPage = await opsCtx.newPage();
  await signIn(opsPage, 'ops@zivanta-demo.local');
  await opsPage.getByTestId('nav-clients').click();
  await expect(opsPage.getByTestId('new-client-btn')).toHaveCount(0);
  await opsPage.getByTestId('nav-settings').click();
  await expect(opsPage.getByTestId('save-settings-btn')).toHaveCount(0);
  await opsCtx.close();

  // 2. ADMIN creates multi-contact/address client with validation check & inspects timeline
  const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await adminCtx.newPage();
  await signIn(page, 'admin@zivanta-demo.local');
  await page.getByTestId('nav-clients').click();
  await page.getByTestId('new-client-btn').click();

  // Trigger inline Zod error on invalid GSTIN
  const clientName = `Sprint2 Metrology ${Date.now()}`;
  await page.getByTestId('client-name-input').fill(clientName);
  await page.getByTestId('client-gstin-input').fill('BADGSTIN');
  await page.getByTestId('save-client-btn').click();
  await expect(page.getByText(/GSTIN must be 15 valid characters/i)).toBeVisible();

  // Fix GSTIN, add 2 contacts + 2 addresses
  await page.getByTestId('client-gstin-input').fill('07ABCDE1234F1Z5');
  await page.getByTestId('client-state-input').fill('07');
  await page.getByTestId('contact-name-0').fill('Rohan Sharma');
  await page.getByTestId('add-contact-btn').click();
  await page.getByTestId('contact-name-1').fill('Meera Nair');
  await page.getByTestId('address-line1-0').fill('Plot 21, Industrial Area');
  await page.getByTestId('add-address-btn').click();
  await page.getByTestId('address-line1-1').fill('Site Block B, Okhla');
  await page.getByTestId('save-client-btn').click();

  // Open Client 360 detail & timeline view
  const card = page.getByTestId(`client-card-${clientName}`);
  await expect(card).toBeVisible({ timeout: 15_000 });
  await card.getByRole('button', { name: 'Timeline' }).click();
  await expect(page.getByTestId('client-detail-view')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('Rohan Sharma')).toBeVisible();
  await expect(page.getByText('Meera Nair')).toBeVisible();
  await expect(page.getByText('CLIENT_CREATED')).toBeVisible({ timeout: 15_000 });

  // 3. Unsynced work warning on offline logout + clean account switch (A22)
  await adminCtx.setOffline(true);
  await page.getByRole('button', { name: 'Back to Clients' }).click();
  await page.getByTestId('new-client-btn').click();
  await page.getByTestId('client-name-input').fill(`Unsynced Guard ${Date.now()}`);
  await page.getByTestId('save-client-btn').click();

  await page.getByTestId('desktop-logout-btn').click();
  await expect(page.getByText('Unsynced Changes Warning')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();

  // Reconnect, sync, then sign out cleanly and sign in as SALES
  await adminCtx.setOffline(false);
  await page.getByTestId('sync-status-pill').click();
  await expect(page.getByTestId('sync-status-pill')).toContainText('Synced', { timeout: 15_000 });

  await page.getByTestId('desktop-logout-btn').click();
  await expect(page.locator('#login-email')).toBeVisible({ timeout: 10_000 });

  await signIn(page, 'sales@zivanta-demo.local');
  await expect(page.getByText(/SALES/i).first()).toBeVisible();
  await adminCtx.close();
});
