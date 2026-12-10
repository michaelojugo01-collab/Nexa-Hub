import { createApiClient } from '@nexa/api-contract';
import { describe, expect, it } from 'vitest';

import { createMockBackend } from '../backend';
import { MOCK_OTP_CODE } from '../fixtures';

function setup(seedInbox?: boolean) {
  const backend = createMockBackend({ seedInbox });
  const fetch = backend.fetch({ delayMs: 0 });
  const anon = createApiClient({ baseUrl: 'https://t', fetch });
  return async (phone: string) => {
    const { challengeId } = await anon.requestOtp({ phone, channel: 'sms' });
    const s = await anon.verifyOtp({ challengeId, code: MOCK_OTP_CODE, deviceId: 'd' });
    return createApiClient({
      baseUrl: 'https://t',
      fetch,
      auth: { getAccessToken: () => s.accessToken, refresh: async () => null, onSessionEnded() {} },
    });
  };
}

const events = (page: { data: { event: string }[] }) => page.data.map((n) => n.event);

describe('fixture inbox (seedInbox)', () => {
  it('starts Chidi and Adaeze with their fixture history, newest first', async () => {
    const user = setup(true);
    const chidi = await user('+2348055550000');
    expect(events(await chidi.listNotifications())).toEqual([
      'message_received',
      'order_paid',
      'refund_escalated',
      'refund_completed',
    ]);
    expect((await chidi.getUnreadNotificationCount()).count).toBe(1);

    const adaeze = await user('+2348031234567');
    expect(events(await adaeze.listNotifications())).toEqual([
      'sale',
      'message_received',
      'refund_requested',
      'payout_paid',
    ]);
  });

  it('seeds each user once, on the first read of their inbox', async () => {
    const user = setup(true);
    const chidi = await user('+2348055550000');
    const first = (await chidi.listNotifications()).data.length;
    expect(first).toBe(4);
    expect((await chidi.listNotifications()).data).toHaveLength(first);
  });

  it('is off by default, so tests start with an empty inbox', async () => {
    const chidi = await setup()('+2348055550000');
    expect((await chidi.listNotifications()).data).toEqual([]);
  });
});
