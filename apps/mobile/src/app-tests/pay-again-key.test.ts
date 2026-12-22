import { ApiError, type Order } from '@nexa/api-contract';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { newIdempotencyKey } from '@/features/checkout/keys';
import { startPayment } from '@/features/checkout/pay';
import { api, mockOrders, mockServer } from '@/lib/api/client';
import { resetAppState, signInAs } from '@/test/session-helpers';

/** Audit M-01: paying again after a lost reply must not start a second payment. */
jest.mock('@/lib/config', () => require('@/test/mock-config'));

const CHIDI = '+2348055550000';

describe('one key per payment attempt', () => {
  let order: Order;
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    await signInAs(CHIDI);
    order = await api.createOrder(
      { productId: 'prd_006', expectedPrice: { amountKobo: 250_000, currency: 'NGN' } },
      newIdempotencyKey('ord'),
    );
  });
  afterEach(() => jest.restoreAllMocks());

  /** The server got it, the phone didn't hear back. */
  function loseReplyOnce() {
    const real = api.payOrder.bind(api);
    jest.spyOn(api, 'payOrder').mockImplementationOnce(async (...args) => {
      await real(...args);
      throw new ApiError(0, { code: 'NETWORK_ERROR', message: 'No reply' });
    });
  }
  const payments = () => mockOrders!.paymentsOf(order.id);

  it('a retry after a lost reply returns the same payment', async () => {
    loseReplyOnce();
    await expect(startPayment(order, 'card')).rejects.toThrow('No reply');
    await startPayment(order, 'card');
    expect(await payments()).toHaveLength(1);
  });

  it('two taps at once make one payment', async () => {
    const [a, b] = await Promise.all([startPayment(order, 'card'), startPayment(order, 'card')]);
    expect(a.paymentId).toBe(b.paymentId);
    expect(await payments()).toHaveLength(1);
  });

  it('another way to pay is another attempt, never the old one', async () => {
    loseReplyOnce();
    await expect(startPayment(order, 'card')).rejects.toThrow();
    expect((await startPayment(order, 'bank_transfer')).method).toBe('bank_transfer');
  });

  it('after the lost attempt failed, Pay again is a new attempt', async () => {
    loseReplyOnce();
    await expect(startPayment(order, 'card')).rejects.toThrow();
    const [first] = await payments();
    const failed = { ...order, payment: { id: first!.id, status: 'failed' } } as never as Order;
    expect((await startPayment(failed, 'card')).paymentId).not.toBe(first!.id);
  });

  it('only startPayment calls POST /pay', () => {
    const src = join(__dirname, '..');
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((n) => {
        const p = join(dir, n);
        if (statSync(p).isDirectory()) return /tests?(__)?$/.test(n) ? [] : walk(p);
        return /\.tsx?$/.test(n) ? [p] : [];
      });
    const users = walk(src).filter((p) => /api\.payOrder\(/.test(readFileSync(p, 'utf8')));
    expect(users.map((p) => p.slice(src.length + 1))).toEqual(['features/checkout/pay.ts']);
  });
});
