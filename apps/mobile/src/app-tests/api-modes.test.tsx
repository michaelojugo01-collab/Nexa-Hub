import { fireEvent, screen } from '@testing-library/react-native';
import { renderRouter } from 'expo-router/testing-library';
import { act } from 'react';

import { api } from '@/lib/api/client';
import { useModuleModes } from '@/lib/api/module-modes';
import { useAuthStore } from '@/stores/auth-store';
import { ApiModesScreen } from '@/features/dev/ApiModesScreen';

jest.mock('@/lib/config', () => require('@/test/mock-config'));

const realFetch = jest.fn(
  async (_url: string, _init?: RequestInit) =>
    new Response(JSON.stringify({ code: 'NOT_BUILT', message: 'Not built yet.' }), { status: 501 }),
);
const before = global.fetch;

beforeEach(() => {
  realFetch.mockClear();
  global.fetch = realFetch as unknown as typeof fetch;
  act(() => useModuleModes.getState().setAll('mock'));
});
afterAll(() => {
  global.fetch = before;
});

it('starts with every part on the mock', async () => {
  expect(useModuleModes.getInitialState().modes).toEqual({});
  await expect(api.listProductTypes()).resolves.toBeTruthy();
  expect(realFetch).not.toHaveBeenCalled();
});

it('sends a switched part to the real API: a name, never the mock token', async () => {
  useAuthStore.setState({
    accessToken: 'at.usr_chidi.1.x',
    user: { id: 'usr_chidi' } as never,
  });
  useModuleModes.getState().setMode('catalogue', 'real');
  await expect(api.listProductTypes()).rejects.toMatchObject({ code: 'NOT_BUILT' });
  const [url, init] = realFetch.mock.calls[0]!;
  const headers = new Headers(init!.headers);
  expect(url).toBe('http://localhost:4000/v1/product-types');
  expect(headers.get('Authorization')).toBeNull();
  expect(headers.get('X-Nexa-Dev-User')).toBe('usr_chidi');

  // Staging is shared: it gets no pretend person at all.
  useModuleModes.getState().setServer('staging');
  await expect(api.listProductTypes()).rejects.toBeTruthy();
  const [stagingUrl, staging] = realFetch.mock.calls[1]!;
  expect(stagingUrl).toBe('https://test.nexahub.ng/v1/product-types');
  expect(new Headers(staging!.headers).has('X-Nexa-Dev-User')).toBe(false);
  useModuleModes.getState().setServer('local');
});

it('keeps the mock usable while accounts are real', async () => {
  useAuthStore.setState({ accessToken: 'a-real-token', user: { id: 'real' } as never });
  useModuleModes.getState().setMode('accounts', 'real');
  await expect(api.listConversations({})).resolves.toHaveProperty('data');
  expect(realFetch).not.toHaveBeenCalled();
});

it('has a switch for each part', async () => {
  useAuthStore.setState({ status: 'signedOut', accessToken: null, user: null });
  await renderRouter({ index: ApiModesScreen });
  fireEvent(screen.getByTestId('api-mode-chat'), 'valueChange', true);
  await screen
    .findByText('Real API', { exact: true, selector: undefined } as never)
    .catch(() => null);
  expect(useModuleModes.getState().modes.chat).toBe('real');
  fireEvent.press(screen.getByTestId('api-all-mock'));
  expect(useModuleModes.getState().modes.chat).toBe('mock');
});
