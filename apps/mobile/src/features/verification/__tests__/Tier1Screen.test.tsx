import { act, fireEvent, screen } from '@testing-library/react-native';
import { usePreventScreenCapture } from 'expo-screen-capture';
import { AppState, type AppStateStatus } from 'react-native';

import { mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queuedEvents } from '@/lib/events/queue';
import { renderWithProviders } from '@/test/render';
import { resetAppState, signInAs } from '@/test/session-helpers';

import { Tier1Screen } from '../Tier1Screen';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.mock('expo-router', () => require('@/test/mock-router'));

jest.setTimeout(60_000);

const TUNDE = '+2348066660000'; // Tier 0 seller
const DOB = '12/05/1994';

const consoleSpies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
  jest.spyOn(console, m).mockImplementation(() => {}),
);

async function open() {
  await signInAs(TUNDE);
  const view = await renderWithProviders(<Tier1Screen />, { queryClient });
  await screen.findByTestId('tier1-form');
  return view;
}

async function attempt(number: string, dob = DOB) {
  await fireEvent.changeText(screen.getByTestId('tier1-number-field'), number);
  await fireEvent.changeText(screen.getByTestId('tier1-dob-field'), dob);
  await fireEvent.press(screen.getByTestId('tier1-submit'));
}

/** Everywhere the app could have kept the number: none of them may hold it. */
function expectNumberNowhere(number: string) {
  const cache = JSON.stringify(
    queryClient
      .getQueryCache()
      .getAll()
      .map((q) => q.state.data),
  );
  const mutations = JSON.stringify(
    queryClient
      .getMutationCache()
      .getAll()
      .map((m) => m.state.variables),
  );
  const { __keychain } = require('@/lib/auth/keychain') as { __keychain: Map<string, string> };
  const { __fs } = jest.requireMock('expo-file-system') as { __fs: Map<string, Uint8Array> };
  const files = [...__fs.values()].map((b) => new TextDecoder().decode(b)).join('\n');
  const logged = JSON.stringify(consoleSpies.flatMap((s) => s.mock.calls));
  const events = JSON.stringify(queuedEvents());
  for (const place of [cache, mutations, [...__keychain.values()].join(), files, logged, events]) {
    expect(place).not.toContain(number);
  }
}

describe('Tier 1: BVN / NIN', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    consoleSpies.forEach((s) => s.mockClear());
  });

  it('blocks screenshots and shows the hints, consent and attempts from the server', async () => {
    await open();
    expect(usePreventScreenCapture).toHaveBeenCalledWith('nexa-kyc');
    expect(screen.getByTestId('tier1-number')).toHaveTextContent(/\*565\*0#/);
    await fireEvent.press(screen.getByTestId('tier1-type-nin'));
    expect(screen.getByTestId('tier1-number')).toHaveTextContent(/\*346#/);
    expect(screen.getByTestId('tier1-consent')).toHaveTextContent(/licensed identity service/);
    expect(screen.getByTestId('tier1-attempts')).toHaveTextContent('3 attempts left today.');
  });

  it('verifies, shows only the masked number, and keeps the number nowhere', async () => {
    await open();
    await attempt('22200000001');
    expect(await screen.findByTestId('tier1-result-verified')).toBeOnTheScreen();
    expect(screen.getByTestId('tier1-masked')).toHaveTextContent(/BVN\s+•+0001/);
    expect(screen.queryByTestId('tier1-form')).not.toBeOnTheScreen();
    expect(screen.getByTestId('tier1-result-verified')).toHaveTextContent(/Tier 1/);
    expect(screen.queryByText(/22200000001/)).not.toBeOnTheScreen();
    expectNumberNowhere('22200000001');
  });

  it('validates locally and sends nothing when the fields are incomplete', async () => {
    await open();
    await attempt('1234', '31/02/1990');
    expect(screen.getByText('A BVN has 11 digits.')).toBeOnTheScreen();
    expect(screen.getByText('Enter your date of birth as DD/MM/YYYY.')).toBeOnTheScreen();
    expect(screen.getByTestId('tier1-attempts')).toHaveTextContent('3 attempts left today.');
  });

  it.each([
    ['22200000002', 'KYC_NAME_MISMATCH', /doesn’t match the name on your profile/],
    ['22200000003', 'KYC_DOB_MISMATCH', /date of birth doesn’t match.*2 attempts left today/],
    ['22200000004', 'KYC_INVALID_NUMBER', /couldn’t find that BVN.*2 attempts left today/],
    ['22200000005', 'KYC_ALREADY_USED', /already linked to another Nexa Hub account/],
    ['22200000006', 'KYC_VENDOR_DOWN', /can’t check identities right now/],
  ])('shows the server’s answer for %s (%s)', async (number, code, message) => {
    await open();
    await attempt(number);
    expect(await screen.findByTestId(`tier1-result-${code}`)).toBeOnTheScreen();
    expect(screen.getByTestId('tier1-result-message')).toHaveTextContent(message);
    expectNumberNowhere(number);
  });

  it('offers the right next steps for a name mismatch', async () => {
    await open();
    await attempt('22200000002');
    await screen.findByTestId('tier1-result-KYC_NAME_MISMATCH');
    const { router } = jest.requireMock('expo-router') as { router: { push: jest.Mock } };
    await fireEvent.press(screen.getByTestId('tier1-update-bank'));
    expect(router.push).toHaveBeenCalledWith('/seller/bank-account');
    expect(screen.getByTestId('tier1-contact-support')).toBeOnTheScreen();
  });

  it('a vendor outage does not use an attempt', async () => {
    await open();
    await attempt('22200000006');
    expect(await screen.findByText('This didn’t count as an attempt.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('tier1-try-again'));
    expect(await screen.findByTestId('tier1-attempts')).toHaveTextContent('3 attempts left today.');
  });

  it('sends a borderline case to manual review with the ETA', async () => {
    await open();
    await attempt('22200000007');
    expect(await screen.findByTestId('tier1-result-manual_review')).toBeOnTheScreen();
    expect(await screen.findByTestId('tier1-review-eta')).toHaveTextContent(/Usually/);
    expect(screen.getByTestId('tier1-masked')).toHaveTextContent(/•+0007/);
    expectNumberNowhere('22200000007');
  });

  it('stops after three failed attempts, with the time to try again', async () => {
    const first = await open();
    for (let i = 0; i < 2; i++) {
      await attempt('22200000004');
      await screen.findByTestId('tier1-result-KYC_INVALID_NUMBER');
      await fireEvent.press(screen.getByTestId('tier1-try-again'));
      await screen.findByTestId('tier1-form');
    }
    await attempt('22200000004');
    await screen.findByTestId('tier1-result-KYC_INVALID_NUMBER');
    expect(screen.getByTestId('tier1-result-message')).toHaveTextContent(/No attempts left today/);
    expect(screen.getByTestId('tier1-retry-at')).toBeOnTheScreen();
    expect(screen.queryByTestId('tier1-try-again')).not.toBeOnTheScreen();

    // Next time the screen opens, the server says so before anything is typed.
    await first.unmount();
    await renderWithProviders(<Tier1Screen />, { queryClient });
    expect(await screen.findByTestId('tier1-exceeded')).toBeOnTheScreen();
    expect(screen.queryByTestId('tier1-form')).not.toBeOnTheScreen();
  });

  it('clears the number when the screen loses focus', async () => {
    await open();
    await fireEvent.changeText(screen.getByTestId('tier1-number-field'), '22200000001');
    await fireEvent.changeText(screen.getByTestId('tier1-dob-field'), DOB);
    expect(screen.getByTestId('tier1-number-field').props.value).toBe('22200000001');
    const { blurFocusedScreens } = jest.requireMock('expo-router') as {
      blurFocusedScreens: () => void;
    };
    await act(async () => blurFocusedScreens());
    expect(screen.getByTestId('tier1-number-field').props.value).toBe('');
    expect(screen.getByTestId('tier1-dob-field').props.value).toBe('');
  });

  it('clears the number when the app goes to the background', async () => {
    const listeners: ((s: AppStateStatus) => void)[] = [];
    // Not jest.spyOn: AppState.addEventListener is already a jest.fn here, and restoring a
    // spy on it would wipe its stand-in subscription for the following tests.
    const original = AppState.addEventListener;
    AppState.addEventListener = ((_type: string, fn: (s: AppStateStatus) => void) => {
      listeners.push(fn);
      return { remove: () => {} };
    }) as typeof AppState.addEventListener;
    const view = await open();
    await fireEvent.changeText(screen.getByTestId('tier1-number-field'), '22200000001');
    await act(async () => listeners.forEach((fn) => fn('background')));
    expect(screen.getByTestId('tier1-number-field').props.value).toBe('');
    await view.unmount();
    AppState.addEventListener = original;
  });

  it('shows the verified state with the masked number to a Tier 1 seller', async () => {
    await signInAs('+2348031234567'); // Adaeze: Tier 1
    await renderWithProviders(<Tier1Screen />, { queryClient });
    expect(await screen.findByTestId('tier1-verified')).toBeOnTheScreen();
    expect(screen.getByTestId('tier1-masked')).toHaveTextContent(/•/);
    expect(screen.queryByTestId('tier1-form')).not.toBeOnTheScreen();
  });

  it('shows the offline state when the status cannot load', async () => {
    await signInAs(TUNDE);
    const { useMockControl } =
      require('@/mocks/mock-control') as typeof import('@/mocks/mock-control');
    useMockControl.setState({ offline: true });
    await renderWithProviders(<Tier1Screen />, { queryClient });
    expect(await screen.findByTestId('tier1-error', {}, { timeout: 8000 })).toBeOnTheScreen();
    useMockControl.setState({ offline: false });
    await fireEvent.press(screen.getByTestId('tier1-error-retry'));
    expect(await screen.findByTestId('tier1-form')).toBeOnTheScreen();
  });
});
