/**
 * Makes the contract's examples from what the mock server really answered, so none is invented.
 *
 *   cd packages/mocks
 *   CONTRACT_EXAMPLES=/tmp/calls.jsonl npx vitest run
 *   node scripts/contract-examples.mjs /tmp/calls.jsonl
 *
 * Writes packages/api-contract/examples/{requests,responses}.json: one per operation, lists cut to
 * one item, tokens and identity numbers blanked. `pnpm lint:api` checks them against their schemas.
 * Only operations `openapi.yaml` points at (`./examples/…`) are kept.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const contract = new URL('../../api-contract/', import.meta.url);
const yaml = readFileSync(new URL('openapi.yaml', contract), 'utf8');
const wanted = (kind) =>
  new Set([...yaml.matchAll(new RegExp(`examples/${kind}\\.json#/(\\w+)`, 'g'))].map((m) => m[1]));

const SECRET = /token|secret|password|signature/i;
const NUMBER = /^(idNumber|bvn|nin|number)$/;
function clean(value, name = '') {
  // A ledger posting needs both its sides; every other list is clear from one item.
  if (Array.isArray(value))
    return value.slice(0, name === 'lines' ? 4 : 1).map((v) => clean(v, name));
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, clean(v, k)]));
  if (typeof value !== 'string') return value;
  if (SECRET.test(name)) return 'example-only';
  if (NUMBER.test(name) && /^\d{11}$/.test(value)) return '00000000000';
  // A signed address: the signature isn't part of the example.
  return value.replace(/([?&](?:sig|signature|token|expires)=)[^&]+/gi, '$1example');
}
const filled = (v) =>
  v && typeof v === 'object'
    ? Object.values(v).reduce((n, x) => n + filled(x), 0)
    : v === null || v === '' || v === undefined
      ? 0
      : 1;
/** The fullest call that is still short enough to read. */
function better(a, b) {
  if (!b) return true;
  const size = (v) => JSON.stringify(v).length;
  const [sa, sb] = [size(a), size(b)];
  if (sa > 4000 || sb > 4000) return sa < sb;
  return filled(a) > filled(b);
}

const kinds = { requests: {}, responses: {} };
const keep = { requests: wanted('requests'), responses: wanted('responses') };
for (const line of readFileSync(process.argv[2], 'utf8').split('\n').filter(Boolean)) {
  const [operation, , sent, body] = JSON.parse(line);
  for (const [kind, raw] of [
    ['requests', sent],
    ['responses', body],
  ]) {
    if (raw === null || raw === undefined || !keep[kind].has(operation)) continue;
    const value = clean(raw);
    if (better(value, kinds[kind][operation]?.value)) kinds[kind][operation] = { value };
  }
}
for (const [kind, found] of Object.entries(kinds)) {
  const sorted = Object.fromEntries(Object.entries(found).sort(([a], [b]) => (a < b ? -1 : 1)));
  writeFileSync(new URL(`examples/${kind}.json`, contract), `${JSON.stringify(sorted, null, 2)}\n`);
  const missing = [...keep[kind]].filter((o) => !found[o]);
  console.log(`${kind}: ${Object.keys(found).length}, missing: ${missing.join(', ') || 'none'}`);
}
