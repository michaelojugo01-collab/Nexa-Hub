import { moduleOf, realModules, switchedFetch, type ApiModule } from '@nexa/api-contract';
import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';

const yaml = readFileSync(new URL('../../../api-contract/openapi.yaml', import.meta.url), 'utf8');

/** Every path with the tag of its first operation, straight from the contract. */
const paths = [...yaml.matchAll(/^ {2}(\/(?:admin\/)?v1\/\S+):\n([\s\S]*?)(?=^ {2}\/|^\S)/gm)].map(
  ([, path, body]) => ({ path: path!, tag: /tags: \[([^\]]+)\]/.exec(body!)?.[1]?.split(',')[0] }),
);

const BY_TAG: Record<string, ApiModule[]> = {
  Auth: ['accounts'],
  Me: ['accounts'],
  Legal: ['accounts'],
  Verification: ['accounts'],
  Stores: ['accounts', 'discovery'],
  'Public web': ['accounts'],
  Products: ['catalogue'],
  Library: ['catalogue'],
  Checkout: ['money'],
  Webhooks: ['money'],
  Earnings: ['money'],
  Refunds: ['money'],
  Notifications: ['notifications'],
  Chat: ['chat'],
  Discovery: ['discovery'],
  Analytics: ['analytics'],
  Referrals: ['referrals'],
  Tips: ['tips'],
  Bundles: ['bundles'],
  Imports: ['imports'],
  Memberships: ['memberships'],
  Broadcast: ['memberships'],
  Physical: ['physical'],
  PhysicalOrders: ['physical'],
  Services: ['services', 'memberships'],
  Campus: ['campus'],
  Reviews: ['reviews'],
  Badges: ['reviews'],
  Earner: ['earner'],
  Campaigns: ['campaigns'],
  Events: ['events'],
};

it('knows the part of every path in the contract', () => {
  expect(paths.length).toBeGreaterThan(300);
  const wrong = paths
    .filter((p) => p.tag !== 'Admin')
    .filter((p) => !BY_TAG[p.tag ?? '']?.includes(moduleOf(p.path)))
    .map((p) => `${p.path} [${p.tag}] → ${moduleOf(p.path)}`);
  expect(wrong).toEqual([]);
});

it('sends each part where it is switched to', async () => {
  const mock = vi.fn(async () => new Response('mock'));
  const real = vi.fn(async () => new Response('real'));
  const send = switchedFetch({
    modes: () => ({ catalogue: 'real' }),
    mock,
    real,
    realUrl: () => 'http://localhost:4000',
    forReal: (init) => ({ ...init, headers: { a: 'b' } }),
  });
  await send('https://mock.test/v1/products/prd_1?x=1', {});
  await send('https://mock.test/v1/orders', {});
  expect(real).toHaveBeenCalledExactlyOnceWith('http://localhost:4000/v1/products/prd_1?x=1', {
    headers: { a: 'b' },
  });
  expect(mock).toHaveBeenCalledExactlyOnceWith('https://mock.test/v1/orders', {});
});

it('reads the list of real parts, and refuses a wrong name', () => {
  expect(realModules('')).toEqual({});
  expect(realModules('chat, tips')).toEqual({ chat: 'real', tips: 'real' });
  expect(Object.keys(realModules('all'))).toHaveLength(19);
  expect(() => realModules('payments')).toThrow('"payments" is not a part');
});
