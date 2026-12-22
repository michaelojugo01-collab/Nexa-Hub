import { KEYED_ACTIONS, needsAttemptKey, createApiClient } from '@nexa/api-contract';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

import { createMockFetch } from '../mock-fetch';

/** Audit M-02: every action that moves money or stock carries a key; a repeat does nothing. */
const contract = readFileSync(
  createRequire(import.meta.url).resolve('@nexa/api-contract/openapi.yaml'),
  'utf8',
).split('\n');

/** "POST /v1/…" for every operation whose parameters include the Idempotency-Key. */
function keyedInContract() {
  const found: string[] = [];
  let path = '';
  let method = '';
  for (const line of contract) {
    const p = /^ {2}(\/\S+):$/.exec(line);
    const m = /^ {4}(get|post|put|patch|delete):$/.exec(line);
    if (p) [path, method] = [p[1]!, ''];
    else if (m) method = m[1]!.toUpperCase();
    else if (/^ {6,8}- \$ref: '#\/components\/parameters\/IdempotencyKey'$/.test(line))
      found.push(`${method} ${path}`);
  }
  return found;
}

describe('actions that move money or stock', () => {
  const inContract = keyedInContract();

  it('the contract requires a key on each', () => {
    for (const action of KEYED_ACTIONS) expect(inContract).toContain(action);
    expect(inContract).toContain('POST /v1/orders');
  });

  it('the key is never optional', () => {
    expect(contract.some((l) => l.includes('IdempotencyKeyOptional'))).toBe(false);
  });

  it.each([
    ...KEYED_ACTIONS.map((a) => a.replace(/\{\w+\}/g, 'x_1').split(' ') as [string, string]),
  ])('the server refuses %s %s without a key', async (method, path) => {
    const res = await createMockFetch()(`https://api.test${path}`, { method, headers: {} });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: 'VALIDATION_ERROR' });
  });

  it('matches whole paths only', () => {
    expect(needsAttemptKey('POST', '/v1/orders/ord_1/approve')).toBe(true);
    expect(needsAttemptKey('GET', '/v1/orders/ord_1/approve')).toBe(false);
    expect(needsAttemptKey('POST', '/v1/orders/ord_1/notes')).toBe(false);
  });
});

describe('the client’s key', () => {
  type Sent = { path: string; key: string | undefined };
  function clientWith(answers: ((path: string) => Response | 'lost')[]) {
    const sent: Sent[] = [];
    const client = createApiClient({
      baseUrl: '',
      fetch: async (path, init) => {
        sent.push({ path, key: (init.headers as Record<string, string>)['Idempotency-Key'] });
        const answer = answers[sent.length - 1]!(path);
        if (answer === 'lost') throw new Error('no answer');
        return answer;
      },
    });
    return { client, sent };
  }
  const ok = () => new Response('{}', { status: 200 });
  const lost = () => 'lost' as const;
  const fault = () => new Response('{"code":"X","message":"x"}', { status: 500 });
  const refused = () => new Response('{"code":"X","message":"x"}', { status: 409 });

  it('is the same after no answer or a server fault, and new after success', async () => {
    const { client, sent } = clientWith([lost, fault, ok, ok]);
    await client.approveServiceOrder('o1').catch(() => null);
    await client.approveServiceOrder('o1').catch(() => null);
    await client.approveServiceOrder('o1');
    await client.approveServiceOrder('o1');
    const [a, b, c, d] = sent.map((s) => s.key);
    expect(a).toMatch(/^.{16,64}$/);
    expect([b, c]).toEqual([a, a]);
    expect(d).not.toBe(a);
  });

  it('is new after a refusal, for other answers, and for another order', async () => {
    const { client, sent } = clientWith([refused, lost, lost, lost]);
    await client.requestServiceRevision('o1', { note: 'Bigger logo' }).catch(() => null);
    await client.requestServiceRevision('o1', { note: 'Bigger logo' }).catch(() => null);
    await client.requestServiceRevision('o1', { note: 'Smaller logo' }).catch(() => null);
    await client.requestServiceRevision('o2', { note: 'Smaller logo' }).catch(() => null);
    expect(new Set(sent.map((s) => s.key)).size).toBe(4);
  });

  it('a lost cancel is not replayed after the membership was resumed', async () => {
    const { client, sent } = clientWith([lost, ok, ok]);
    await client.cancelSubscription('s1').catch(() => null);
    await client.resumeSubscription('s1');
    await client.cancelSubscription('s1');
    expect(sent[2]!.key).not.toBe(sent[0]!.key);
  });
});
