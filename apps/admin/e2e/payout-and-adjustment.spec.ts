import { expect, test, type Page } from '@playwright/test';

const API = 'http://localhost:4011';
const REASON = 'Checking the bank details with the seller first.';

test.beforeEach(async ({ request }) => {
  await request.post(`${API}/__mock/reset`);
});

async function signIn(page: Page, email: string) {
  await page.getByTestId('sign-in-email').fill(email);
  await page.getByTestId('sign-in-password').fill('nexa-admin');
  await page.getByTestId('sign-in-submit').click();
  await page.getByTestId('two-step-code').fill('123456');
  await page.getByTestId('two-step-submit').click();
}

test('finance freezes a scheduled payout (typing the seller’s name), then unfreezes it', async ({
  page,
}) => {
  await page.goto('/payouts?status=scheduled');
  await signIn(page, 'femi@nexahub.ng');
  const table = page.getByTestId('payouts-table');
  await expect(table.getByTestId('payout-status').first()).toBeVisible();
  await table.locator('tbody tr').first().click();
  await expect(page.getByTestId('payout-detail')).toBeVisible();

  await page.getByTestId('payout-freeze').click();
  await page.getByTestId('payout-freeze-dialog-reason').fill(REASON);
  await expect(page.getByTestId('payout-freeze-dialog-confirm')).toBeDisabled();
  const name = (await page
    .getByTestId('payout-freeze-dialog')
    .locator('label span.font-semibold')
    .textContent())!;
  await page.getByTestId('payout-freeze-dialog-typed').fill(name);
  await page.getByTestId('payout-freeze-dialog-confirm').click();
  await expect(page.getByTestId('payout-status')).toContainText('Frozen');
  await expect(page.getByTestId('payout-notice')).toContainText('The seller sees');

  await page.getByTestId('payout-unfreeze').click();
  await page.getByTestId('payout-unfreeze-dialog-reason').fill(REASON);
  await page.getByTestId('payout-unfreeze-dialog-confirm').click();
  await expect(page.getByTestId('payout-status')).toContainText('Scheduled');
  await expect(page.getByTestId('payout-history')).toContainText('Unfrozen');
});

test('an adjustment needs a second person: Femi proposes, Ifeoma approves', async ({ page }) => {
  await page.goto('/adjustments');
  await signIn(page, 'femi@nexahub.ng');
  await page.getByTestId('adjustments-propose').click();
  await page.getByTestId('propose-amount').fill('2500');
  await page.getByTestId('propose-seller').fill('usr_adaeze');
  await page.getByTestId('propose-note').fill('Goodwill credit for a late payout');
  await page.getByTestId('propose-reason').fill(REASON);
  await page.getByTestId('propose-confirm').click();
  await expect(page.getByTestId('adjustment-waiting')).toContainText('someone else');
  await expect(page.getByTestId('adjustment-approve')).toHaveCount(0);
  const url = page.url();

  await page.getByTestId('sign-out').click();
  await page.goto(url);
  await signIn(page, 'ifeoma@nexahub.ng');
  await page.getByTestId('adjustment-approve').click();
  await page.getByTestId('adjustment-approve-dialog-reason').fill(REASON);
  await page.getByTestId('adjustment-approve-dialog-confirm').click();
  await expect(page.getByTestId('adjustment-status')).toHaveText('Approved');
  await page.getByTestId('adjustment-posting').click();
  await expect(page.getByTestId('posting-detail')).toContainText('Adjustment');
});
