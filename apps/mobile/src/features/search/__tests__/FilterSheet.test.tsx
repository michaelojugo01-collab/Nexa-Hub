import { act, fireEvent, screen } from '@testing-library/react-native';

import { renderWithProviders } from '@/test/render';

import { FilterSheet } from '../FilterSheet';
import { emptyFilters } from '../search-params';

const facets = {
  types: [{ value: 'A1', label: 'Ebooks and guides', count: 12 }],
  categories: [{ value: 'food', label: 'Food & cooking', count: 7 }],
  priceRanges: [
    { label: 'Under ₦2,000', minPriceKobo: null, maxPriceKobo: 199_999, count: 5 },
    { label: '₦2,000 – ₦5,000', minPriceKobo: 200_000, maxPriceKobo: 500_000, count: 3 },
  ],
};

async function open(onApply: jest.Mock, kind: 'products' | 'stores' = 'products') {
  jest.useFakeTimers();
  await renderWithProviders(
    <FilterSheet
      visible
      onClose={() => {}}
      filters={{ ...emptyFilters, q: 'jollof' }}
      kind={kind}
      facets={facets}
      onApply={onApply}
    />,
  );
  await act(async () => {
    await jest.advanceTimersByTimeAsync(700);
  });
}

describe('FilterSheet', () => {
  afterEach(() => jest.useRealTimers());

  it('sends naira as kobo, with type and sort', async () => {
    const onApply = jest.fn();
    await open(onApply);
    await fireEvent.press(screen.getByTestId('filter-type-A1'));
    await fireEvent.press(screen.getByTestId('filter-sort-price_desc'));
    await fireEvent.changeText(screen.getByTestId('filter-price-min-field'), '1,500');
    await fireEvent.changeText(screen.getByTestId('filter-price-max-field'), '₦10000.50');
    await fireEvent.press(screen.getByTestId('filter-apply'));
    expect(onApply).toHaveBeenCalledWith({
      ...emptyFilters,
      q: 'jollof',
      type: 'A1',
      sort: 'price_desc',
      minKobo: 150_000,
      maxKobo: 1_000_050,
    });
  });

  it('uses the server’s quick picks as they are', async () => {
    const onApply = jest.fn();
    await open(onApply);
    await fireEvent.press(screen.getByTestId('filter-price-Under ₦2,000'));
    await fireEvent.press(screen.getByTestId('filter-apply'));
    expect(onApply.mock.calls[0][0]).toMatchObject({ minKobo: null, maxKobo: 199_999 });
  });

  it('refuses a lowest price above the highest, and words that are not amounts', async () => {
    const onApply = jest.fn();
    await open(onApply);
    await fireEvent.changeText(screen.getByTestId('filter-price-min-field'), '5000');
    await fireEvent.changeText(screen.getByTestId('filter-price-max-field'), '100');
    expect(screen.getByTestId('filter-price-error')).toHaveTextContent(/can’t be more/);
    await fireEvent.press(screen.getByTestId('filter-apply'));
    expect(onApply).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByTestId('filter-price-max-field'), 'two k');
    expect(screen.getByTestId('filter-price-error')).toHaveTextContent(/amount in naira/);
  });

  it('offers stores only relevance and newest, with no type or price', async () => {
    await open(jest.fn(), 'stores');
    expect(screen.queryByTestId('filter-sort-price_asc')).not.toBeOnTheScreen();
    expect(screen.getByTestId('filter-sort-newest')).toBeOnTheScreen();
    expect(screen.queryByTestId('filter-type-any')).not.toBeOnTheScreen();
    expect(screen.queryByTestId('filter-price-min')).not.toBeOnTheScreen();
  });
});
