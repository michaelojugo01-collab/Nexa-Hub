import { act, fireEvent, screen } from '@testing-library/react-native';


import { renderWithProviders } from '@/test/render';

import { BreakdownBars } from '../charts/BreakdownBars';
import { TrendChart } from '../charts/TrendChart';

// The real chart library here (jest.setup.ts gives other tests a stand-in).
jest.unmock('react-native-gifted-charts');

const points = [
  { start: '2026-11-30T23:00:00Z', label: 'Mon 1 Dec', value: 250000 },
  { start: '2026-12-01T23:00:00Z', label: 'Tue 2 Dec', value: 475000 },
];

async function layout(testID: string) {
  await act(async () => {
    fireEvent(screen.getByTestId(`${testID}-chart`), 'layout', {
      nativeEvent: { layout: { width: 320, height: 200, x: 0, y: 0 } },
    });
  });
}

describe('analytics charts', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(async () => {
    // The library's own width timers: let them run before the test ends.
    await act(async () => {
      jest.runOnlyPendingTimers();
    });
    jest.useRealTimers();
  });

  it('draws the server’s points, says the server’s summary, and shows a table on request', async () => {
    await renderWithProviders(
      <TrendChart
        points={points}
        previous={points}
        unit="kobo"
        hidden={false}
        summary="Gross sales, last 7 days, by day: highest Tue 2 Dec."
        testID="trend"
      />,
    );
    await layout('trend');
    expect(screen.getByTestId('trend-chart').props.accessibilityLabel).toBe(
      'Gross sales, last 7 days, by day: highest Tue 2 Dec.',
    );
    await fireEvent.press(screen.getByTestId('trend-toggle'));
    expect(screen.getByTestId('trend-table')).toHaveTextContent(/Tue 2 Dec₦4,750₦4,750/);
  });

  it('hides money in tables when amounts are hidden', async () => {
    await renderWithProviders(
      <TrendChart points={points} unit="kobo" hidden summary="x" testID="trend" />,
    );
    await layout('trend');
    await fireEvent.press(screen.getByTestId('trend-toggle'));
    expect(screen.getByTestId('trend-table')).not.toHaveTextContent(/₦4,750/);
    expect(screen.getByTestId('trend-table')).toHaveTextContent(/₦ ••••/);
  });

  it('draws breakdown bars from the server’s shares', async () => {
    await renderWithProviders(
      <BreakdownBars
        rows={[
          { key: 'card', label: 'Card', value: 120, share: 60, count: 120 },
          { key: 'ussd', label: 'USSD', value: 80, share: 40, count: 80 },
        ]}
        unit="count"
        hidden={false}
        summary="Orders by payment method."
        testID="bars"
      />,
    );
    await layout('bars');
    expect(screen.getByTestId('bars-row-card')).toHaveTextContent(/Card12060%/);
  });
});
