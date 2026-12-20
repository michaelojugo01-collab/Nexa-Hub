import { createApiClient } from '@nexa/api-contract';
import { createMockBackend, MOCK_OTP_CODE } from '@nexa/mocks';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { adminApi, setAdminFetch } from '@/lib/api';
import { renderPanel } from '@/test/render';

const REASON = 'The member asked support to stop it this month.';

function r3Backend() {
  const backend = createMockBackend({ flagOn: () => true });
  setAdminFetch(backend.fetch({ delayMs: 0 }));
  return backend;
}

async function fan(backend: ReturnType<typeof createMockBackend>, phone: string) {
  const fetch = backend.fetch({ delayMs: 0 });
  const anon = createApiClient({ baseUrl: 'http://mock', fetch });
  const { challengeId } = await anon.requestOtp({ phone, channel: 'sms' });
  const s = await anon.verifyOtp({ challengeId, code: MOCK_OTP_CODE, deviceId: 'd' });
  return createApiClient({
    baseUrl: 'http://mock',
    fetch,
    auth: { getAccessToken: () => s.accessToken, refresh: async () => null, onSessionEnded() {} },
  });
}

describe('reports on members’ posts and broadcasts (R3 Part B)', () => {
  it('a moderator removes a reported post; fans lose it, the creator sees our note', async () => {
    const backend = r3Backend();
    const chidi = await fan(backend, '+2348055550000');
    const report = await chidi.createReport({
      target: { type: 'post', id: 'post_fx_ad_1' },
      reason: 'inappropriate',
      detail: 'Not okay. Call me on 0803 111 2222.',
    });

    const { user } = await renderPanel(`/reports/${report.id}`, { as: 'moderator', backend });
    expect(await screen.findByTestId('report-message')).toHaveTextContent('Reported post');
    expect(screen.getByTestId('report-detail-text')).not.toHaveTextContent('0803');
    await user.click(screen.getByTestId('report-remove_content'));
    await user.type(await screen.findByTestId('report-remove_content-dialog-reason'), REASON);
    await user.click(screen.getByTestId('report-remove_content-dialog-confirm'));
    await waitFor(() =>
      expect(screen.getByTestId('report-status')).toHaveTextContent('Action taken'),
    );

    await expect(chidi.getPost('post_fx_ad_1')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const adaeze = await fan(backend, '+2348031234567');
    const own = await adaeze.getMyPost('post_fx_ad_1');
    expect(own.removedNote).toMatch(/community rules/);
    // The creator never sees the admin's reason.
    expect(own.removedNote).not.toContain(REASON);
  });

  it('support can triage a broadcast report but not remove it', async () => {
    const backend = r3Backend();
    const chidi = await fan(backend, '+2348055550000');
    const report = await chidi.createReport({
      target: { type: 'broadcast', id: 'bc_fx_ad_3' },
      reason: 'scam',
    });
    await renderPanel(`/reports/${report.id}`, { as: 'support', backend });
    expect(await screen.findByTestId('report-message')).toHaveTextContent(
      'Reported broadcast message',
    );
    expect(screen.queryByTestId('report-remove_content')).toBeNull();
  });
});

describe('memberships (R3)', () => {
  it('support sees a fan’s memberships on the user page and opens one', async () => {
    r3Backend();
    const { user } = await renderPanel('/users/usr_chidi', { as: 'support' });
    const card = await screen.findByTestId('user-memberships');
    const fan = await within(card).findByTestId('user-memberships-fan');
    expect(fan).toHaveTextContent(/Past due/);
    expect(card).not.toHaveTextContent(/\+234|@/);

    await user.click(within(fan).getByTestId('user-memberships-fan-sub_fx_chidi_ad'));
    expect(await screen.findByTestId('subscription-detail')).toBeInTheDocument();
    expect(screen.getByTestId('subscription-status')).toHaveTextContent(/Past due/);
    expect(screen.getByTestId('subscription-invoices')).toHaveTextContent(
      /Retrying|Failed|Pending/,
    );
  });

  it('a creator’s tiers and members show on their page', async () => {
    r3Backend();
    await renderPanel('/users/usr_adaeze', { as: 'finance' });
    const tiers = await screen.findByTestId('user-memberships-tiers');
    expect(tiers).toHaveTextContent(/Supporter/);
    expect(tiers).toHaveTextContent(/VIP/);
    expect(screen.getByTestId('user-memberships-members')).toBeInTheDocument();
  });

  it('cancel at period end takes a reason and is audited', async () => {
    r3Backend();
    const { user } = await renderPanel('/subscriptions/sub_fx_chidi_ss', { as: 'support' });
    await user.click(await screen.findByTestId('subscription-cancel-period_end'));
    await user.type(
      await screen.findByTestId('subscription-cancel-period_end-dialog-reason'),
      REASON,
    );
    await user.click(screen.getByTestId('subscription-cancel-period_end-dialog-confirm'));
    await waitFor(() =>
      expect(screen.getByTestId('subscription-status')).toHaveTextContent(/Cancelled/),
    );
    const log = await adminApi.listAuditLog({ action: 'subscription.cancel' });
    expect(log.data[0]).toMatchObject({ reason: REASON });
  });

  it('moderators see no Memberships card', async () => {
    r3Backend();
    await renderPanel('/users/usr_chidi', { as: 'moderator' });
    await screen.findByTestId('user-detail');
    expect(screen.queryByTestId('user-memberships')).toBeNull();
  });
});
