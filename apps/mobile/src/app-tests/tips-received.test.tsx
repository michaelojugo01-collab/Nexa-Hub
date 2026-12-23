import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { mockOrders, mockServer } from '@/lib/api/client';
import { useFlagOverrides } from '@/lib/flags';
import { useMockControl } from '@/mocks/mock-control';
import { resetAppState, signInAs } from '@/test/session-helpers';

/** Audit T-03: Supporters and one received tip. */
jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(60_000);

const T = { timeout: 10_000 };
const ADAEZE = '+2348031234567';
const tipSaying = async (words: string) =>
  (await mockOrders!.allOrders()).find((o) => o.tip?.message?.includes(words))!.id;

beforeEach(async () => {
  await resetAppState();
  await mockServer!.reset();
  useFlagOverrides.setState({ overrides: { tips: true } });
});
afterEach(async () => {
  await act(async () => {});
  useMockControl.setState({ offline: false });
  useFlagOverrides.setState({ overrides: {} });
});

it('Supporters: names and ranks for the server’s months, never an amount', async () => {
  await renderRouter('./src/app', { initialUrl: '/supporters/adaezeprints' });
  expect(await screen.findByTestId('supporters-list', {}, T)).toBeOnTheScreen();
  expect(screen.getByTestId('supporters')).not.toHaveTextContent(/₦|\+234/);
  const months = screen.getAllByTestId(/^supporters-month-/);
  expect(months.length).toBeGreaterThan(1);
  const other = months.find((m) => !m.props.accessibilityState?.selected)!;
  await fireEvent.press(other);
  await waitFor(
    () =>
      expect(
        screen.getByTestId(other.props.testID as string).props.accessibilityState,
      ).toMatchObject({ selected: true }),
    T,
  );
});

it('a received tip shows the server’s sums, and its message can be reported once', async () => {
  await signInAs(ADAEZE);
  const id = await tipSaying('Love the adire mockups');
  await renderRouter('./src/app', { initialUrl: `/seller/tips/${id}` });
  expect(await screen.findByTestId('received-tip-amount', {}, T)).toHaveTextContent('₦1,000');
  expect(screen.getByTestId('received-tip-message')).toHaveTextContent(/Love the adire mockups/);
  await fireEvent.press(screen.getByTestId('received-tip-report'));
  await act(async () => void (await jest.advanceTimersByTimeAsync(600)));
  expect(screen.getByTestId('report-tip-send')).toBeDisabled();
  await fireEvent.press(screen.getByTestId('report-tip-reason-spam'));
  await fireEvent.press(screen.getByTestId('report-tip-send'));
  expect(await screen.findByTestId('received-tip-reported', {}, T)).toBeOnTheScreen();
  expect(screen.queryByTestId('received-tip-report')).toBeNull();
});

it('somebody else’s tip is not found', async () => {
  await signInAs('+2348077770000');
  const id = await tipSaying('Love the adire mockups');
  await renderRouter('./src/app', { initialUrl: `/seller/tips/${id}` });
  expect(await screen.findByTestId('received-tip-missing', {}, T)).toBeOnTheScreen();
});
