/**
 * Tests only. Import first. Starts the clock of this test file on 22 December 2026 and lets it run: monthly
 * boards are empty on the 1st, and the fixtures' 90-day badge rule depends on today's date.
 */
const Real = Date;
const offset = Real.parse('2026-12-22T10:00:00Z') - Real.now();

globalThis.Date = class extends Real {
  constructor(...args: [] | [number | string | Date]) {
    super(...((args.length ? args : [Real.now() + offset]) as [number]));
  }
  static override now() {
    return Real.now() + offset;
  }
} as DateConstructor;

export {};
