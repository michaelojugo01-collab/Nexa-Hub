import { dayRangeWords } from '../dates';

describe('dayRangeWords', () => {
  it('shows the year once inside one year', () => {
    expect(dayRangeWords('2026-10-12', '2026-11-10')).toBe('12 Oct – 10 Nov 2026');
  });
  it('shows both years across a new year', () => {
    expect(dayRangeWords('2025-12-28', '2026-01-03')).toBe('28 Dec 2025 – 3 Jan 2026');
  });
  it('leaves input it does not understand alone', () => {
    expect(dayRangeWords('soon', '2026-01-03')).toBe('soon – 2026-01-03');
  });
});
