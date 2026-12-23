import { describe, expect, it } from 'vitest';

import { explainers } from '../onboarding/explainers';

describe('rule lines (GET /v1/explainers)', () => {
  it('each rule once, with the server’s number in it', () => {
    const rules = explainers().rules!;
    expect(new Set(rules.map((r) => r.id)).size).toBe(rules.length);
    const text = Object.fromEntries(rules.map((r) => [r.id, r.text]));
    expect(text.min_price).toBe('₦100 or more');
    expect(text.seller_answer).toBe('The seller has 48 hours to answer.');
    expect(text.payout_pause).toContain('24 hours');
    expect(text.attribution).toContain('7 days');
  });
});
