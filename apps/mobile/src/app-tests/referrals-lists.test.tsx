import '@nexa/mocks/late-december';

import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import { api, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { resetAppState, signInAs } from '@/test/session-helpers';

/** Audit T-03: the referral lists with the demo history in them, empty, and when they fail. */
jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.mock('@nexa/mocks', () => {
  const mocks = jest.requireActual('@nexa/mocks');
  return {
    ...mocks,
    createMockBackend: (options: object) =>
      mocks.createMockBackend({ ...options, seedReferrals: true }),
  };
});
jest.setTimeout(60_000);

const T = { timeout: 10_000 };
const ADAEZE = '+2348031234567';
const TOLU = '+2348022220000';
const CHIDI = '+2348055550000';

beforeEach(async () => {
  await resetAppState();
  await mockServer!.reset();
  queryClient.clear();
  useFlagOverrides.setState({ overrides: { referrals: true, ambassadors: true } });
});
afterEach(async () => {
  await act(async () => {});
  jest.restoreAllMocks();
  useFlagOverrides.setState({ overrides: {} });
});
const open = (url: string) => renderRouter('./src/app', { initialUrl: url });

it('everything earned from referrals, as the server lists it', async () => {
  await signInAs(ADAEZE);
  const first = (await api.listReferralEarnings()).data[0]!;
  await open('/account/refer/earnings');
  expect(await screen.findByTestId('referral-earnings-list', {}, T)).toBeOnTheScreen();
  expect(screen.getByTestId(new RegExp(`${first.id}$`))).toHaveTextContent(/₦/);
});

it('nothing earned yet', async () => {
  await signInAs(CHIDI);
  await open('/account/refer/earnings');
  expect(await screen.findByTestId('referral-earnings-empty', {}, T)).toBeOnTheScreen();
});

it('a list that fails can be asked for again', async () => {
  await signInAs(ADAEZE);
  const broken = jest.spyOn(api, 'listReferralEarnings').mockRejectedValue(new Error('x'));
  await open('/account/refer/earnings');
  const retry = await screen.findByTestId('referral-earnings-error-retry', {}, T);
  broken.mockRestore();
  await fireEvent.press(retry);
  expect(await screen.findByTestId('referral-earnings-list', {}, T)).toBeOnTheScreen();
});

it('an ambassador’s sign-ups', async () => {
  await signInAs(TOLU);
  await open('/account/ambassador/signups');
  expect(await screen.findByTestId('ambassador-signups-screen-list', {}, T)).toBeOnTheScreen();
  expect(screen.getByTestId('ambassador-signups-screen')).not.toHaveTextContent(/\+?234\d{7}/);
});

it('a paid ambassador month shows its payout', async () => {
  await signInAs(TOLU);
  const paid = (await api.listAmbassadorPeriods()).data.find((p) => p.status === 'paid')!;
  await open(`/account/ambassador/periods/${paid.id}`);
  expect(await screen.findByTestId('ambassador-period-paid', {}, T)).toBeOnTheScreen();
});
