import { describe, expect, it } from 'vitest';

import { check, checkAnswer, operationFor, type Schema } from './contract-check';

/** The check itself (audit C-03): it must notice, or a green run means nothing. */
const money = { $ref: '#/components/schemas/Money' };

describe('the contract check', () => {
  it('accepts what fits and names what doesn’t', () => {
    expect(check(money, { amountKobo: 5000, currency: 'NGN' })).toEqual([]);
    expect(check(money, { amountKobo: 50.5, currency: 'NGN' })[0]).toMatch(/amountKobo: should be/);
    expect(check(money, { currency: 'NGN' })).toEqual(['body.amountKobo: missing']);
    expect(check(money, { amountKobo: 1, currency: 'USD' })).toHaveLength(1);
    expect(check(money, { amountKobo: 1, currency: 'NGN', naira: 5 }, 'body', true)).toEqual([
      'body.naira: not in the contract',
    ]);
  });

  it('reads combined shapes, and refuses a keyword it doesn’t know', () => {
    const both: Schema = {
      allOf: [
        { type: 'object', required: ['a'], properties: { a: { type: 'string' } } },
        { type: 'object', properties: { b: { type: ['string', 'null'] } } },
      ],
    };
    expect(check(both, { a: 'x', b: null }, 'body', true)).toEqual([]);
    expect(check(both, { a: 'x', c: 1 }, 'body', true)).toEqual(['body.c: not in the contract']);
    expect(check({ oneOf: [{ type: 'string' }, { type: 'integer' }] }, true)).toHaveLength(1);
    expect(check({ patternProperties: {} }, {})[0]).toMatch(/can’t read/);
  });

  it('finds the operation, and an answer the contract doesn’t have', () => {
    expect(operationFor('GET', 'https://t/v1/stores/adaezeprints?x=1')?.operationId).toBe(
      'getStore',
    );
    expect(operationFor('GET', 'https://t/v1/nothing')).toBeUndefined();
    const flags = operationFor('GET', '/v1/flags')!;
    expect(checkAnswer(flags, 418, { code: 'TEAPOT', message: 'No' })).toEqual([
      '418 TEAPOT: this answer isn’t in the contract',
    ]);
    expect(checkAnswer(flags, 200, { flags: { a: 'yes' }, updatedAt: 'today' })).toHaveLength(2);
  });
});
