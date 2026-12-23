import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { mockServer } from '@/lib/api/client';
import { useMockControl } from '@/mocks/mock-control';
import { useSignInStore } from '@/stores/sign-in-store';
import { resetAppState } from '@/test/session-helpers';

/** Audit T-03: a code by email. */
jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(60_000);

const T = { timeout: 10_000 };
const write = (text: string) => fireEvent.changeText(screen.getByTestId('email-input'), text);

beforeEach(async () => {
  await resetAppState();
  await mockServer!.reset();
  await renderRouter('./src/app', { initialUrl: '/email-sign-in' });
  await screen.findByTestId('email-sign-in-screen', {}, T);
});
afterEach(async () => {
  await act(async () => {});
  useMockControl.setState({ offline: false });
});

it('a wrong address is caught before anything is sent', async () => {
  await write('ada@');
  await fireEvent.press(screen.getByTestId('email-submit'));
  expect(await screen.findByText(/valid email/i, {}, T)).toBeOnTheScreen();
  expect(screen.getByTestId('email-sign-in-screen')).toBeOnTheScreen();
});

it('offline says so and keeps the address; the next try goes to the code', async () => {
  await write('new.person@example.com');
  useMockControl.setState({ offline: true });
  await fireEvent.press(screen.getByTestId('email-submit'));
  expect(await screen.findByTestId('email-error', {}, T)).toHaveTextContent(/offline/i);
  expect(screen.getByDisplayValue('new.person@example.com')).toBeOnTheScreen();
  useMockControl.setState({ offline: false });
  await fireEvent.press(screen.getByTestId('email-submit'));
  await waitFor(() => expect(screen).toHavePathname('/verify'), T);
  expect(useSignInStore.getState().destination).toEqual({
    kind: 'email',
    email: 'new.person@example.com',
  });
});
