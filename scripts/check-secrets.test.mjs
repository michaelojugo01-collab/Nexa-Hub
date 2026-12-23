import assert from 'node:assert/strict';
import { test } from 'node:test';

import { findSecrets } from './check-secrets.mjs';

const kinds = (path, text) => findSecrets(path, text).map(([, kind]) => kind);
// Put together here, so this file never holds something that looks real.
const fake = (...parts) => parts.join('');

test('finds keys, and says which line', () => {
  const text = `ok\nconst k = '${fake('sk_', 'live_', 'a1'.repeat(12))}'`;
  assert.deepEqual(findSecrets('a.ts', text), [[2, 'payment provider secret key']]);
  assert.deepEqual(kinds('a.txt', fake('-----BEGIN ', 'PRIVATE KEY-----')), ['private key']);
  assert.deepEqual(kinds('a.ts', fake('AK', 'IA', 'ABCDEFGHIJKLMNOP')), ['AWS key']);
  assert.deepEqual(kinds('a.ts', fake('postgres://nexa:', 'hunter22@db.example.com')), [
    'password inside a web address',
  ]);
});

test('finds files that must never be committed', () => {
  for (const path of [
    'apps/web/.env.production',
    'apps/mobile/.env.local',
    'AuthKey.p8',
    'upload.jks',
  ])
    assert.equal(kinds(path, '').length, 1, path);
  assert.deepEqual(kinds('apps/mobile/.env', 'EXPO_PUBLIC_USE_MOCKS=true'), []);
});

test('leaves ordinary text alone', () => {
  assert.deepEqual(kinds('a.ts', "const id = 'sk_test_'; const re = /sk_(live|test)_/;"), []);
  assert.deepEqual(kinds('a.ts', 'https://nexahub.app/@adaeze'), []);
});
