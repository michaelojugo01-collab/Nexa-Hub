import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const API = 'http://localhost:4011';

test.beforeEach(async ({ request }) => {
  await request.post(`${API}/__mock/reset`);
});

async function phoneSignIn(request: APIRequestContext, phone: string) {
  const otp = await (
    await request.post(`${API}/v1/auth/otp/request`, { data: { phone, channel: 'sms' } })
  ).json();
  const session = await (
    await request.post(`${API}/v1/auth/otp/verify`, {
      data: { challengeId: otp.challengeId, code: '123456', deviceId: 'e2e' },
    })
  ).json();
  return { Authorization: `Bearer ${session.accessToken}` };
}

async function adminSignIn(page: Page, email: string, path: string) {
  await page.goto(path);
  await page.getByTestId('sign-in-email').fill(email);
  await page.getByTestId('sign-in-password').fill('nexa-admin');
  await page.getByTestId('sign-in-submit').click();
  await page.getByTestId('two-step-code').fill('123456');
  await page.getByTestId('two-step-submit').click();
}

test('a buyer reports a listing, support sends it to moderation, a moderator rejects it', async ({
  page,
}) => {
  // Adaeze's live listing, reported by Chidi from his phone.
  const adaeze = await phoneSignIn(page.request, '+2348031234567');
  const mine = await (
    await page.request.get(`${API}/v1/products?owner=me&state=live`, { headers: adaeze })
  ).json();
  const listing = mine.data.find((p: { state: string }) => p.state === 'live');
  const chidi = await phoneSignIn(page.request, '+2348055550000');
  const report = await (
    await page.request.post(`${API}/v1/reports`, {
      headers: chidi,
      data: {
        productId: listing.id,
        reason: 'copied',
        detail: 'These are my patterns. WhatsApp me on 0803 111 2222.',
      },
    })
  ).json();

  // Support (Bisi) triages the report.
  await adminSignIn(page, 'bisi@nexahub.ng', '/reports');
  await expect(page.getByTestId('role-badge')).toHaveText('Support');
  await page.getByTestId(`reports-table-row-${report.id}`).click();
  await expect(page.getByTestId('report-detail-text')).not.toContainText('0803');
  await page.getByTestId('report-send_to_moderation').click();
  await page
    .getByTestId('report-send_to_moderation-dialog-reason')
    .fill('Looks like a copy of another store’s pack.');
  await page.getByTestId('report-send_to_moderation-dialog-confirm').click();
  await expect(page.getByTestId('report-status')).toHaveText('In moderation');
  await page.getByTestId('sign-out').click();

  // A moderator (Kemi) rejects it with a note for the seller.
  await adminSignIn(page, 'kemi@nexahub.ng', '/moderation?source=report');
  await expect(page.getByTestId('role-badge')).toHaveText('Moderator');
  await page.getByTestId('moderation-table').getByText(listing.title).click();
  await page.getByTestId('moderation-reject').click();
  await page
    .getByTestId('moderation-reject-dialog-reason')
    .fill('Matches the reporter’s published pack exactly.');
  await page
    .getByTestId('moderation-reject-dialog-note')
    .fill('This looks copied from another store. Upload only your own designs.');
  await page.getByTestId('moderation-reject-dialog-confirm').click();
  await expect(page.getByTestId('moderation-item-status')).toHaveText('Rejected');

  // The seller's phone sees it unpublished, with the note; the reporter's report is resolved.
  const own = await (
    await page.request.get(`${API}/v1/products/${listing.id}`, { headers: adaeze })
  ).json();
  expect(own.state).toBe('unpublished');
  expect(own.review).toMatchObject({
    status: 'not_approved',
    note: 'This looks copied from another store. Upload only your own designs.',
  });

  await page.getByTestId('nav-audit_log').click();
  await expect(page.getByTestId('audit-table')).toContainText('moderation.reject');
});
