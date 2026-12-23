import { ApiError } from '@nexa/api-contract';

import {
  describeCrash,
  reportCrash,
  resetCrashReports,
  scrub,
  sendCrashesTo,
  setCrashRoute,
  watchForCrashes,
  type CrashReport,
} from '../crash-reports';

/** Addition 4: a report says what broke, never who it happened to. */
beforeEach(resetCrashReports);

describe('what a report never holds', () => {
  it.each([
    ['Call +234 803 123 4567 failed', '+234 803'],
    ['No user ada@example.com', 'ada@'],
    ['GET https://api.nexahub.ng/v1/me?token=abc', 'token'],
    ['Unexpected value "Chidi Nwosu, 12 Allen"', 'Chidi'],
    ['Bad token at.usr_adaeze.1799999999.f00', 'usr_adaeze'],
    ['BVN 22200000007 refused', '222'],
    ['Paid ₦1,250,000.00 twice', '1,250'],
    ['Broken text “half a sentence that never ends 5', 'half'],
  ])('%s', (message, secret) => {
    expect(scrub(message)).not.toContain(secret);
  });

  it('keeps what a developer needs', () => {
    const plain = "Cannot read property 'title' of undefined";
    expect(scrub(plain)).toBe(plain);
  });

  it('uses the server’s code, not its words', () => {
    const error = new ApiError(409, {
      code: 'PRICE_CHANGED',
      message: 'Adaeze changed the price.',
    });
    expect(describeCrash(error, 'screen').message).toBe('409 PRICE_CHANGED');
    expect(JSON.stringify(describeCrash(error, 'screen'))).not.toContain('Adaeze');
  });

  it('has the route’s pattern, and stack lines without the message', () => {
    setCrashRoute(['product', '[store]', '[product]']);
    const error = new Error('Chidi Nwosu\nsecond line');
    error.stack = `Error: Chidi Nwosu\nsecond line\n    at Price (http://10.0.0.4:8081/src/Price.tsx?user=ada:4:2)`;
    const report = describeCrash(error, 'app');
    expect(report.route).toBe('product/[store]/[product]');
    expect(report.stack).toEqual(['at Price (Price.tsx:4:2)']);
  });
});

describe('sending', () => {
  it('hands over earlier crashes once a service is connected, and stops at 20', () => {
    const got: CrashReport[] = [];
    reportCrash(new Error('early'), 'app');
    sendCrashesTo((r) => got.push(r));
    expect(got.map((r) => r.message)).toEqual(['early']);
    for (let i = 0; i < 50; i += 1) reportCrash(new Error('again'), 'screen');
    expect(got).toHaveLength(20);
  });

  it('never throws, whatever the service or the error does', () => {
    sendCrashesTo(() => {
      throw new Error('service down');
    });
    expect(() => reportCrash(null, 'app')).not.toThrow();
  });

  it('reports what stops the app, and still lets the system handle it', () => {
    const system = jest.fn();
    let handler: (e: unknown, fatal?: boolean) => void = system;
    watchForCrashes({ getGlobalHandler: () => handler, setGlobalHandler: (h) => (handler = h) });
    const got: CrashReport[] = [];
    sendCrashesTo((r) => got.push(r));
    handler(new Error('small'), false);
    handler(new Error('big'), true);
    expect(got.map((r) => r.message)).toEqual(['big']);
    expect(system).toHaveBeenCalledTimes(2);
  });
});
