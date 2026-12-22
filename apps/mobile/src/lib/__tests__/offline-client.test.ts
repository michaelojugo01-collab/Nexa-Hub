import { onlineManager } from '@tanstack/react-query';

import { refuseOffline } from '@/lib/api/offline-transport';
import { createQueryClient } from '@/lib/api/query-client';

/** Audit B-01, B-02. */
describe('offline requests', () => {
  const client = createQueryClient();
  beforeAll(() => client.mount());
  afterEach(() => {
    onlineManager.setOnline(true);
    client.clear();
  });
  afterAll(() => client.unmount());

  it('refuses a request at once instead of sending it', async () => {
    const send = jest.fn(async () => new Response('{}'));
    onlineManager.setOnline(false);
    await expect(refuseOffline(send)('https://x/v1/me', {})).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
  });

  it('a write fails offline and is not sent when the phone is back', async () => {
    const send = jest.fn(async () => new Response('{}'));
    const mutation = client.getMutationCache().build(client, {
      ...client.defaultMutationOptions(),
      mutationFn: () => refuseOffline(send)('https://x/v1/orders/1/approve', { method: 'POST' }),
    });
    onlineManager.setOnline(false);
    await expect(mutation.execute(undefined)).rejects.toThrow();
    onlineManager.setOnline(true);
    await new Promise((r) => setTimeout(r, 20));
    expect(send).not.toHaveBeenCalled();
  });

  it('a read fails without retrying, never paused', async () => {
    const queryFn = jest.fn(async () => {
      throw new Error('offline');
    });
    onlineManager.setOnline(false);
    await expect(
      client.fetchQuery({ queryKey: ['x'], queryFn, retry: undefined }),
    ).rejects.toThrow();
    expect(queryFn).toHaveBeenCalledTimes(1);
  });
});
