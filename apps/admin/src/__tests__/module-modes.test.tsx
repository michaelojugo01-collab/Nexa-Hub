import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { adminApi } from '@/lib/api';
import { moduleModes } from '@/lib/module-modes';
import { session } from '@/lib/session';
import { renderPanel } from '@/test/render';

const real = vi.fn(
  async (_url: string, _init?: RequestInit) =>
    new Response(JSON.stringify({ code: 'NOT_BUILT', message: 'Not built yet.' }), { status: 501 }),
);

beforeEach(() => {
  real.mockClear();
  vi.stubGlobal('fetch', real);
});
afterEach(() => {
  moduleModes.replace({});
  vi.unstubAllGlobals();
});

it('starts on the mock, and one switched part goes to the real API without the mock token', async () => {
  await renderPanel('/', { as: 'super_admin' });
  await screen.findByTestId('me-name');
  expect(real).not.toHaveBeenCalled();

  await userEvent.click(screen.getByTestId('open-module-modes'));
  await userEvent.click(await screen.findByTestId('mode-money'));
  expect(session.token).toBeTruthy();
  await new Promise((r) => setTimeout(r, 300));
  expect(screen.getByTestId('module-modes')).toBeVisible(); // the panel didn't start again
  expect(screen.getByTestId('env-badge')).toHaveTextContent('MOCK + 1 REAL');
  await expect(adminApi.listPayouts({})).rejects.toMatchObject({ code: 'NOT_BUILT' });
  const [url, init] = real.mock.calls.at(-1)!;
  expect(url).toMatch(/^http:\/\/localhost:4000\/admin\/v1\/payouts/);
  expect(init!.headers).not.toHaveProperty('Authorization');
});

it('moves everything with sign-in, and signs out', async () => {
  await renderPanel('/', { as: 'super_admin' });
  await userEvent.click(await screen.findByTestId('open-module-modes'));
  await userEvent.click(await screen.findByTestId('mode-accounts'));
  expect(session.token).toBeNull();
  expect(Object.values(moduleModes.get()).every((m) => m === 'real')).toBe(true);
  expect(moduleModes.get().campaigns).toBe('real');
});
