import { expect, test, type BrowserContext, type Page } from '@playwright/test';

const DEMO_EMAIL = process.env.ZIVANTA_DEMO_ADMIN_EMAIL ?? 'admin@zivanta-demo.local';
const DEMO_PASSWORD = process.env.ZIVANTA_DEMO_ADMIN_PASSWORD ?? 'ChangeMe@Local123!';

async function loginOnline(page: Page) {
  await page.goto('/');
  await page.fill('#login-email', DEMO_EMAIL);
  await page.fill('#login-password', DEMO_PASSWORD);
  await page.click('button[type="submit"]');
  await expect(page.getByRole('button', { name: 'Clients' }).first()).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Clients' }).first().click();
  await expect(page.getByTestId('new-client-btn')).toBeVisible({ timeout: 15_000 });
}

test('Sprint 1 Offline Sync Spike: offline create, reload, retry idempotency, two-context pull, and conflict resolution', async ({
  browser
}) => {
  const phoneCtx: BrowserContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const laptopCtx: BrowserContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });

  const phone = await phoneCtx.newPage();
  const laptop = await laptopCtx.newPage();

  // 1. Both devices sign in online and pull initial baseline (and let SW activate)
  await loginOnline(phone);
  await loginOnline(laptop);
  await phone.evaluate(async () => {
    if ('serviceWorker' in navigator) {
      await navigator.serviceWorker.ready;
    }
  });

  // Verify no horizontal overflow on 390px mobile
  const overflow = await phone.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth
  );
  expect(overflow).toBe(false);

  // 2. Phone goes offline, creates a client, reloads OFFLINE via SW, and persists local + outbox state
  await phoneCtx.setOffline(true);
  await phone.getByTestId('new-client-btn').click();
  const uniqueName = `Offline Spike Client ${Date.now()}`;
  await phone.getByTestId('client-name-input').fill(uniqueName);
  await phone.getByTestId('save-client-btn').click();

  await expect(phone.getByTestId(`client-card-${uniqueName}`)).toBeVisible();
  await expect(phone.getByTestId('sync-status-pill')).toContainText(/Offline|Pending/i);

  // Reload while offline -> SW serves app shell and IndexedDB preserves client + outbox
  await phone.reload();
  await phone.getByTestId('mobile-nav-clients').click();
  await expect(phone.getByTestId(`client-card-${uniqueName}`)).toBeVisible({ timeout: 15_000 });
  await phone.getByTestId('mobile-nav-sync').click();
  await expect(phone.getByTestId('outbox-op-CREATE')).toBeVisible();

  // 3. Simulate lost push response on first reconnect attempt -> retry must be idempotent
  await phoneCtx.setOffline(false);
  let abortedOnce = false;
  await phone.route('**/api/v1/sync/push', async (route) => {
    if (!abortedOnce) {
      abortedOnce = true;
      // Forward to real server, then drop response to simulate network drop after commit
      const response = await route.fetch();
      expect(response.status()).toBe(200);
      await route.abort('failed');
      return;
    }
    await route.continue();
  });

  await phone.getByTestId('manual-sync-btn').click();
  // First call failed response -> retry succeeds idempotently
  await expect(phone.getByTestId('manual-sync-btn')).toBeVisible();
  await phone.getByTestId('manual-sync-btn').click();
  await expect(phone.getByText('All local changes have been acknowledged by the server.')).toBeVisible({
    timeout: 15_000
  });

  // 4. Laptop pulls canonical record with zero duplicates
  await laptop.getByTestId('sync-status-pill').click();
  await expect(laptop.getByTestId(`client-card-${uniqueName}`)).toBeVisible({ timeout: 15_000 });
  await expect(laptop.getByTestId(`client-card-${uniqueName}`)).toHaveCount(1);

  // 5. Conflict simulation: Phone goes offline on v0, Laptop updates online (v0 -> v1), Phone edits stale v0 offline then syncs
  await phoneCtx.setOffline(true);
  await laptop.getByTestId(`edit-client-${uniqueName}`).click();
  await laptop.getByTestId('client-name-input').fill(`${uniqueName} (Laptop v1)`);
  await laptop.getByTestId('save-client-btn').click();
  await expect(laptop.getByTestId(`client-card-${uniqueName} (Laptop v1)`)).toContainText('SYNCED', {
    timeout: 15_000
  });

  // Phone has not pulled v1 yet -> edits its stale v0 copy offline
  await phone.getByTestId('mobile-nav-clients').click();
  await phone.getByTestId(`edit-client-${uniqueName}`).click();
  await phone.getByTestId('client-name-input').fill(`${uniqueName} (Phone Stale)`);
  await phone.getByTestId('save-client-btn').click();

  // Phone reconnects -> conflict surfaced visibly in Sync Centre
  await phoneCtx.setOffline(false);
  await phone.getByTestId('sync-status-pill').click();
  await phone.getByTestId('mobile-nav-sync').click();
  await expect(phone.getByText(/Conflicts Requiring Review/i)).toBeVisible({ timeout: 15_000 });

  // Resolve conflict by keeping merged name -> syncs cleanly
  await phone.locator('[data-testid^="resolve-conflict-"]').first().click();
  await phone.getByRole('button', { name: 'Save Merged & Sync' }).click();
  await expect(phone.getByText('All local changes have been acknowledged by the server.')).toBeVisible({
    timeout: 15_000
  });

  await phoneCtx.close();
  await laptopCtx.close();
});
