import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { ApiProblem } from '../src/http/api-problem.js';

import { startApp } from './app.js';

/** Handlers for a few real operations, only here, to see the frame at work. */
let answer: unknown;
@Controller()
class Pretend {
  @Get('v1/app-status')
  status() {
    if (answer instanceof Error) throw answer;
    return answer;
  }
  @Post('v1/auth/otp/request')
  @HttpCode(200)
  otp(@Body() body: unknown) {
    return body;
  }
  @Get('v1/orders/:id')
  order(@Param('id') id: string) {
    return { id };
  }
  @Post('v1/orders')
  buy() {
    return { bought: true };
  }
}

const OK = { state: 'ok', title: null, message: null, checkAgainSec: 300 };
const STATUS = '/v1/app-status?platform=ios&version=1.0.0';
const post = (body: string, headers: Record<string, string> = {}) => ({
  method: 'POST',
  body,
  headers: { 'Content-Type': 'application/json', ...headers },
});

let app: Awaited<ReturnType<typeof startApp>>;
beforeAll(async () => {
  app = await startApp({ controllers: [Pretend] });
});
afterAll(() => app.close());

describe('every request', () => {
  it('gets an ID, or keeps a sensible one', async () => {
    answer = OK;
    expect((await app.call(STATUS)).headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/);
    const mine = await app.call(STATUS, { headers: { 'X-Request-Id': 'phone-12345678' } });
    expect(mine.headers.get('x-request-id')).toBe('phone-12345678');
    const bad = await app.call(STATUS, { headers: { 'X-Request-Id': 'a b<script>' } });
    expect(bad.headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('outside the contract is not found', async () => {
    const res = await app.call('/v1/made-up');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ code: 'NOT_FOUND', message: expect.any(String) as string });
    expect((await app.call('/v1/%E0%A4%A')).status).toBe(404);
  });

  it('in the contract but not built says so', async () => {
    const res = await app.call('/v1/product-types');
    expect([res.status, res.body?.code]).toEqual([501, 'NOT_BUILT']);
  });

  it('that needs sign-in or repeat protection can’t run while those are stubs', async () => {
    const order = await app.call('/v1/orders/ord_1', { headers: { Authorization: 'Bearer x' } });
    expect([order.status, order.body?.code]).toEqual([501, 'NOT_BUILT']);
    const body = JSON.stringify({
      productId: 'prd_1',
      expectedPrice: { amountKobo: 1000, currency: 'NGN' },
    });
    const buy = await app.call('/v1/orders', post(body, { 'Idempotency-Key': 'k'.repeat(20) }));
    expect(buy.status).toBe(501);
    const noKey = await app.call('/v1/orders', post(body));
    expect([noKey.status, noKey.body?.code]).toEqual([400, 'VALIDATION_ERROR']);
  });
});

describe('the contract', () => {
  it('refuses a wrong address, body or JSON in the standard shape, without repeating it', async () => {
    const wrong = [
      await app.call('/v1/app-status?platform=toaster&version=1'),
      await app.call('/v1/app-status'),
      await app.call('/v1/auth/otp/request', post('{"phone":12345}')),
      await app.call('/v1/auth/otp/request', post('{"phone":')),
      await app.call('/v1/auth/otp/request', { method: 'POST' }),
    ];
    for (const res of wrong) {
      expect([res.status, res.body?.code]).toEqual([400, 'VALIDATION_ERROR']);
      expect(res.text).not.toMatch(/toaster|12345/);
    }
  });

  it('refuses a body that is too big', async () => {
    const res = await app.call('/v1/auth/otp/request', post(`{"phone":"${'1'.repeat(2e6)}"}`));
    expect([res.status, res.body?.code]).toEqual([413, 'TOO_LARGE']);
  });

  it('lets a right answer through and stops a wrong one', async () => {
    answer = OK;
    expect((await app.call(STATUS)).body).toEqual(OK);
    answer = { state: 'fine' };
    const res = await app.call(STATUS);
    expect([res.status, res.body?.code]).toEqual([500, 'INTERNAL_ERROR']);
  });
});

describe('errors', () => {
  it('a problem on purpose keeps its words; anything else is hidden', async () => {
    answer = new ApiProblem(410, 'STORE_CLOSED', 'This store is closed.');
    expect(await app.call(STATUS)).toMatchObject({
      status: 410,
      body: { code: 'STORE_CLOSED', message: 'This store is closed.' },
    });
    answer = new Error('password=hunter2');
    const res = await app.call(STATUS);
    expect([res.status, res.body?.code]).toEqual([500, 'INTERNAL_ERROR']);
    expect(res.text).not.toContain('hunter2');
  });
});
