import { createApiClient } from '@nexa/api-contract';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { adminApi } from '@/lib/api';
import { renderPanel } from '@/test/render';

describe('feature flags', () => {
  it('support can see the flags but not change them', async () => {
    await renderPanel('/flags', { as: 'support' });
    expect(await screen.findByTestId('flag-tips')).toBeDisabled();
  });

  it('a super-admin changes a flag with a reason, and the app sees it', async () => {
    const { user, backend } = await renderPanel('/flags', { as: 'super_admin' });
    await user.click(await screen.findByTestId('flag-tips'));
    await user.type(await screen.findByTestId('flag-dialog-reason'), 'Trying tips with the team.');
    await user.click(screen.getByTestId('flag-dialog-confirm'));
    await waitFor(() => expect(screen.getByTestId('flag-tips')).toBeChecked());
    const app = createApiClient({ baseUrl: 'http://mock', fetch: backend.fetch({ delayMs: 0 }) });
    expect((await app.getAppFlags()).flags.tips).toBe(true);
  });
});

describe('kill switches', () => {
  it('switching checkout off needs a reason and its name; the app is refused; audited', async () => {
    const { user, backend } = await renderPanel('/kill-switches', { as: 'finance' });
    await user.click(await screen.findByTestId('ks-checkout-toggle'));
    const confirm = await screen.findByTestId('ks-dialog-confirm');
    await user.click(confirm); // no reason, no name: disabled
    expect(confirm).toBeDisabled();
    await user.type(
      screen.getByTestId('ks-dialog-reason'),
      'Provider incident: duplicate charges.',
    );
    await user.type(screen.getByTestId('ks-dialog-typed'), 'Checkout');
    await user.click(confirm);
    await waitFor(() =>
      expect(screen.getByTestId('ks-checkout-state')).toHaveTextContent('Switched off'),
    );
    expect(screen.getByTestId('ks-checkout-changed')).toHaveTextContent(
      'Provider incident: duplicate charges.',
    );

    // The phone app (same pretend servers) is refused at checkout.
    const fetch = backend.fetch({ delayMs: 0 });
    const app = createApiClient({ baseUrl: 'http://mock', fetch });
    const { challengeId } = await app.requestOtp({ phone: '+2348055550000', channel: 'sms' });
    const s = await app.verifyOtp({ challengeId, code: '123456', deviceId: 'd' });
    const chidi = createApiClient({
      baseUrl: 'http://mock',
      fetch,
      auth: { getAccessToken: () => s.accessToken, refresh: async () => null, onSessionEnded() {} },
    });
    await expect(
      chidi.createOrder(
        { productId: 'prd_002', expectedPrice: { amountKobo: 1, currency: 'NGN' } } as never,
        'k1',
      ),
    ).rejects.toMatchObject({ code: 'CHECKOUT_DISABLED', status: 503 });
    const log = await adminApi.listAuditLog({ targetType: 'kill_switch' });
    expect(log.data[0]).toMatchObject({
      action: 'kill_switches.set',
      actor: { role: 'finance' },
      before: { switchedOff: false },
      after: { switchedOff: true },
      reason: 'Provider incident: duplicate charges.',
    });
  });

  it('shows each role only the switches it may change', async () => {
    await renderPanel('/kill-switches', { as: 'finance' });
    await screen.findByTestId('kill-switches');
    expect(screen.getByTestId('ks-payouts-toggle')).toBeInTheDocument();
    expect(screen.getByTestId('ks-publishing-no-role')).toBeInTheDocument();
    expect(screen.getByTestId('ks-signups-no-role')).toBeInTheDocument();
    expect(within(screen.getByTestId('ks-publishing')).getByText('Proposed')).toBeInTheDocument();
  });

  it('switching back on needs a reason only', async () => {
    const { user } = await renderPanel('/kill-switches', { as: 'super_admin' });
    expect(await screen.findByTestId('ks-uploads-state')).toHaveTextContent('Running');
    await adminApi.setKillSwitch('uploads', {
      switchedOff: true,
      reason: 'Storage provider outage.',
      expectedVersion: 1,
    });
    await user.click(await screen.findByTestId('ks-uploads-toggle'));
    // The list was loaded before the change: the server refuses the stale version.
    await user.type(await screen.findByTestId('ks-dialog-reason'), 'Storage provider outage.');
    await user.type(screen.getByTestId('ks-dialog-typed'), 'Uploads');
    await user.click(screen.getByTestId('ks-dialog-confirm'));
    await user.click(await screen.findByTestId('ks-dialog-reload'));
    await waitFor(() =>
      expect(screen.getByTestId('ks-uploads-state')).toHaveTextContent('Switched off'),
    );
    await user.click(screen.getByTestId('ks-uploads-toggle'));
    expect(screen.queryByTestId('ks-dialog-typed')).toBeNull();
    await user.type(await screen.findByTestId('ks-dialog-reason'), 'Storage is back, checked.');
    await user.click(screen.getByTestId('ks-dialog-confirm'));
    await waitFor(() =>
      expect(screen.getByTestId('ks-uploads-state')).toHaveTextContent('Running'),
    );
  });
});

describe('audit log', () => {
  it('a super-admin sees everyone’s entries; others only their own', async () => {
    const first = await renderPanel('/kill-switches', { as: 'finance' });
    await adminApi.setKillSwitch('payouts', {
      switchedOff: true,
      reason: 'Bank partner maintenance window.',
      expectedVersion: 1,
    });
    first.unmount();

    const { user } = await renderPanel('/audit-log', { as: 'super_admin', backend: first.backend });
    const table = await screen.findByTestId('audit-table');
    await waitFor(() => expect(table).toHaveTextContent('Bank partner maintenance window.'));
    expect(table).toHaveTextContent('switchedOff: false → true');
    await user.selectOptions(screen.getByTestId('audit-filter-target-type'), 'user');
    await waitFor(() => expect(screen.getByTestId('audit-table-no-match')).toBeInTheDocument());
  });

  it('support sees only their own actions', async () => {
    const backend = (await renderPanel('/', { as: 'finance' })).backend;
    await adminApi.setKillSwitch('payouts', {
      switchedOff: true,
      reason: 'Bank partner maintenance window.',
      expectedVersion: 1,
    });
    await renderPanel('/audit-log', { as: 'support', backend });
    const table = await screen.findAllByTestId('audit-table');
    await waitFor(() =>
      expect(table.at(-1)!).toHaveTextContent(/Signed in|admin_session|sign_in/i),
    );
    expect(table.at(-1)!.textContent).not.toContain('Bank partner maintenance window.');
  });
});
