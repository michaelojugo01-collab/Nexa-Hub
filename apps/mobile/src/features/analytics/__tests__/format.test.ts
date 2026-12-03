import { formatAxis, formatValue } from '../format';

describe('analytics formatting (F11)', () => {
  it('formats axis labels compactly', () => {
    expect(formatAxis(4_130_000, 'kobo')).toMatch(/^₦41\.3K$/);
    expect(formatAxis(1200, 'count')).toBe('1.2K');
    expect(formatAxis(12, 'percent')).toBe('12%');
  });

  it('shows no label when the chart asks for one that isn’t a number', () => {
    expect(formatAxis(Number('₦'), 'kobo')).toBe('');
    expect(formatAxis(Number.NaN, 'count')).toBe('');
  });

  it('labels axes below zero with a minus sign, never NaN', () => {
    expect(formatAxis(-1_033_000, 'kobo')).toMatch(/^−₦10\.3K$/);
    expect(formatAxis(-5, 'count')).toBe('−5');
  });

  it('hides money when amounts are hidden', () => {
    expect(formatAxis(500_000, 'kobo', true)).toBe('');
    expect(formatValue(500_000, 'kobo', true)).not.toMatch(/\d/);
  });
});
