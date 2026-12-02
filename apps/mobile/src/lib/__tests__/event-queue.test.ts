import { ApiError, type EventBatch } from '@nexa/api-contract';
import { onlineManager } from '@tanstack/react-query';

import { track } from '@/lib/analytics';
import {
  BATCH_SIZE,
  configureEventQueue,
  enqueueEvent,
  flushEvents,
  MAX_QUEUED,
  queuedEvents,
  resetEventQueue,
  scrub,
} from '@/lib/events/queue';

/** F11: behaviour events wait on the phone and go out in batches when online. */
describe('event queue', () => {
  let sent: EventBatch[] = [];
  let failWith: Error | null = null;

  beforeEach(() => {
    resetEventQueue();
    sent = [];
    failWith = null;
    onlineManager.setOnline(true);
    configureEventQueue(async (batch) => {
      if (failWith) throw failWith;
      sent.push(batch);
      return { accepted: batch.events.length, rejected: 0 };
    });
  });

  const view = (i: number) =>
    enqueueEvent({ type: 'product_view', productId: `prd_${i}`, storeId: null, source: 'search' });

  it('sends in batches of at most 50 and empties the queue', async () => {
    for (let i = 0; i < 19; i++) view(i); // under the auto-flush threshold
    expect(queuedEvents()).toHaveLength(19);
    for (let i = 19; i < 120; i++) view(i);
    await flushEvents();
    expect(sent.every((b) => b.events.length <= BATCH_SIZE)).toBe(true);
    expect(sent.flatMap((b) => b.events)).toHaveLength(120);
    expect(queuedEvents()).toHaveLength(0);
  });

  it('waits while offline, survives a restart, and sends when back online', async () => {
    onlineManager.setOnline(false);
    view(1);
    view(2);
    await flushEvents();
    expect(sent).toHaveLength(0);

    // A "restart": the module reads the queue back from its file.
    let restored: unknown[] = [];
    jest.isolateModules(() => {
      restored = (
        require('@/lib/events/queue') as typeof import('@/lib/events/queue')
      ).queuedEvents();
    });
    expect(restored).toHaveLength(2);

    onlineManager.setOnline(true);
    await flushEvents();
    expect(sent.flatMap((b) => b.events).map((e) => e.productId)).toEqual(['prd_1', 'prd_2']);
  });

  it('keeps events after a network failure and drops a batch the server calls invalid', async () => {
    view(1);
    failWith = new ApiError(0, { code: 'NETWORK_ERROR', message: 'offline' });
    await flushEvents();
    expect(queuedEvents()).toHaveLength(1);
    failWith = new ApiError(400, { code: 'VALIDATION_ERROR', message: 'bad' });
    await flushEvents();
    expect(queuedEvents()).toHaveLength(0);
  });

  it('never holds more than the cap (oldest go first)', () => {
    onlineManager.setOnline(false);
    for (let i = 0; i < MAX_QUEUED + 25; i++) view(i);
    expect(queuedEvents()).toHaveLength(MAX_QUEUED);
    expect(queuedEvents()[0]!.productId).toBe('prd_25');
  });

  it('contains no personal data: phone numbers and emails are scrubbed', async () => {
    expect(scrub('call 0803 123 4567 or +2348031234567')).toBe('call [number] or [number]');
    expect(scrub('mail ada@example.com')).toBe('mail [email]');
    track('search_performed', {
      query: 'ada@example.com 08031234567',
      kind: 'products',
      resultCount: 0,
      filters: {
        type: null,
        category: null,
        minPriceKobo: null,
        maxPriceKobo: null,
        sort: 'relevance',
      },
    });
    await flushEvents();
    const json = JSON.stringify(sent);
    expect(json).not.toMatch(/@example|0803|\+234/);
    const e = sent.flatMap((b) => b.events).at(-1)!;
    expect(e).toMatchObject({ type: 'search', source: 'search' });
    expect(e.anonymousId).toMatch(/^anon_/);
    expect(Object.keys(e).sort()).toEqual(
      ['anonymousId', 'at', 'platform', 'props', 'sessionId', 'source', 'type'].sort(),
    );
  });

  it('maps the app’s analytics calls to behaviour events', async () => {
    track('product_view', { productId: 'prd_1', storeId: 'str_1', source: 'home' });
    track('store_view', { storeId: 'str_1', source: 'web_link' });
    track('buy_tapped', { productId: 'prd_1' });
    track('checkout_started', { productId: 'prd_1', method: 'card' });
    track('follow', { storeId: 'str_1' });
    track('filter_applied', { filter: 'sort', value: 'newest', source: 'search' }); // not behaviour
    await flushEvents();
    expect(sent.flatMap((b) => b.events).map((e) => e.type)).toEqual([
      'product_view',
      'store_view',
      'buy_tapped',
      'checkout_started',
      'follow',
    ]);
  });
});
