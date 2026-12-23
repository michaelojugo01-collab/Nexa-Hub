import { describe, expect, it } from 'vitest';

import { loadContract } from '../src/contract/contract.js';

const contract = loadContract();

describe('contract', () => {
  it('has every operation, each found by its own address', () => {
    expect(contract.operations.length).toBeGreaterThan(500);
    for (const op of contract.operations)
      expect(contract.find(op.method, op.path.replace(/\{[^}]+\}/g, 'x'))?.op.method).toBe(
        op.method,
      );
  });

  it('prefers a fixed address to one with an ID in it', () => {
    const fixed = contract.operations.filter((op) => !op.path.includes('{'));
    for (const op of fixed) expect(contract.find(op.method, op.path)?.op.id).toBe(op.id);
  });

  it('can check every request and answer', () => {
    // Compiles all of it: a reference that leads nowhere fails here, not in front of a person.
    const nothing = { params: {}, query: {}, headers: {}, body: {} };
    for (const op of contract.operations) {
      expect(() => contract.checkRequest(op, nothing), op.id).not.toThrow();
      expect(() => contract.checkAnswer(op, 200, {}), op.id).not.toThrow();
      expect(() => contract.checkAnswer(op, 401, {}), op.id).not.toThrow();
    }
  }, 60_000);

  it('knows what needs a sign-in and what moves money', () => {
    const op = (id: string) => contract.operations.find((o) => o.id === id)!;
    expect(op('createOrder')).toMatchObject({ security: ['bearerAuth'], keyed: true });
    expect(op('adminPayoutAction').security).toEqual(['adminBearer']);
    expect(op('getAppStatus')).toMatchObject({ security: [], keyed: false });
  });
});
