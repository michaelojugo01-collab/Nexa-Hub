import { act, renderHook, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { IDLE_WARNING_SEC, useIdleSignOut } from '@/lib/use-idle';
import { session } from '@/lib/session';
import { renderPanel } from '@/test/render';

describe('sign-in (mocked 2-step)', () => {
  it('sends a signed-out visitor to sign-in, then back where they were going', async () => {
    const { user, router } = await renderPanel('/kill-switches');
    expect(await screen.findByTestId('sign-in-email')).toBeInTheDocument();
    expect(router.state.location.search).toContain('next=%2Fkill-switches');

    await user.type(screen.getByTestId('sign-in-email'), 'ola@nexahub.ng');
    await user.type(screen.getByTestId('sign-in-password'), 'nexa-admin');
    await user.click(screen.getByTestId('sign-in-submit'));
    await user.type(await screen.findByTestId('two-step-code'), '123456');
    await user.click(screen.getByTestId('two-step-submit'));

    expect(await screen.findByTestId('kill-switches')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/kill-switches');
    expect(screen.getByTestId('role-badge')).toHaveTextContent('Super-admin');
  });

  it('shows the server’s message for a wrong password or code', async () => {
    const { user } = await renderPanel('/sign-in');
    await user.type(await screen.findByTestId('sign-in-email'), 'kemi@nexahub.ng');
    await user.type(screen.getByTestId('sign-in-password'), 'wrong-password');
    await user.click(screen.getByTestId('sign-in-submit'));
    expect(await screen.findByTestId('sign-in-error')).toBeInTheDocument();

    await user.clear(screen.getByTestId('sign-in-password'));
    await user.type(screen.getByTestId('sign-in-password'), 'nexa-admin');
    await user.click(screen.getByTestId('sign-in-submit'));
    await user.type(await screen.findByTestId('two-step-code'), '000000');
    await user.click(screen.getByTestId('two-step-submit'));
    expect(await screen.findByTestId('sign-in-error')).toBeInTheDocument();
    expect(session.token).toBeNull();
  });

  it('ends the session when the server says it expired', async () => {
    const { backend, router } = await renderPanel('/', { as: 'support' });
    expect(await screen.findByTestId('home-sections')).toBeInTheDocument();
    await act(async () => {
      await backend.reset(); // every session gone
      await router.navigate('/flags');
    });
    expect(await screen.findByTestId('sign-in-ended')).toBeInTheDocument();
    expect(session.token).toBeNull();
  });
});

describe('shell', () => {
  it.each([
    ['support', 'Support'],
    ['moderator', 'Moderator'],
    ['finance', 'Finance'],
    ['super_admin', 'Super-admin'],
  ] as const)('shows %s the sections the server allows, with the role badge', async (as, label) => {
    await renderPanel('/', { as });
    const sidebar = await screen.findByTestId('sidebar');
    expect(screen.getByTestId('role-badge')).toHaveTextContent(label);
    expect(screen.getByTestId('env-badge')).toHaveTextContent('MOCK');
    for (const key of ['home', 'users', 'flags', 'kill_switches', 'audit_log']) {
      expect(within(sidebar).getByTestId(`nav-${key}`)).toBeInTheDocument();
    }
  });

  it('groups the menu, which scrolls on its own (U-11)', async () => {
    await renderPanel('/', { as: 'super_admin' });
    const sidebar = await screen.findByTestId('sidebar');
    expect(
      within(sidebar)
        .getAllByRole('group')
        .map((g) => g.getAttribute('aria-label')),
    ).toEqual(['Overview', 'People', 'Trust and safety', 'Orders and money', 'Growth', 'System']);
    expect(sidebar.className).toMatch(/overflow-y-auto/);
    expect(sidebar.className).toMatch(/min-h-0/);
  });

  it('signs out and clears the session', async () => {
    const { user } = await renderPanel('/', { as: 'moderator' });
    await user.click(await screen.findByTestId('sign-out'));
    expect(await screen.findByTestId('sign-in-email')).toBeInTheDocument();
    expect(screen.queryByTestId('sign-in-ended')).toBeNull(); // no notice for a chosen sign-out
    expect(session.token).toBeNull();
    expect(sessionStorage.getItem('nexa-admin-session')).toBeNull();
  });

  it('finds a user with global search', async () => {
    const { user, router } = await renderPanel('/', { as: 'support' });
    await user.type(await screen.findByTestId('global-search'), 'Adaeze');
    const results = await screen.findByTestId('global-search-results');
    await user.click((await within(results).findAllByRole('option'))[0]!);
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/users\//));
    expect(await screen.findByTestId('user-detail')).toBeInTheDocument();
  });

  it('shows Not found for unknown pages', async () => {
    await renderPanel('/nope', { as: 'support' });
    expect(await screen.findByTestId('not-found')).toBeInTheDocument();
  });
});

describe('idle sign-out', () => {
  afterEach(() => vi.useRealTimers());

  it('warns a minute before and signs out at the timeout; activity resets it', () => {
    vi.useFakeTimers();
    const onTimeout = vi.fn();
    const { result } = renderHook(() => useIdleSignOut(900, onTimeout));
    act(() => vi.advanceTimersByTime((900 - IDLE_WARNING_SEC - 5) * 1000));
    expect(result.current.secondsLeft).toBeNull();
    act(() => window.dispatchEvent(new Event('keydown')));
    act(() => vi.advanceTimersByTime((900 - IDLE_WARNING_SEC + 1) * 1000));
    expect(result.current.secondsLeft).toBeGreaterThan(0);
    // Once warned, moving the mouse is not enough: only "Stay signed in" keeps the session.
    act(() => window.dispatchEvent(new Event('pointermove')));
    act(() => vi.advanceTimersByTime(IDLE_WARNING_SEC * 1000));
    expect(onTimeout).toHaveBeenCalledTimes(1);
  });

  it('"Stay signed in" keeps the session', () => {
    vi.useFakeTimers();
    const onTimeout = vi.fn();
    const { result } = renderHook(() => useIdleSignOut(900, onTimeout));
    act(() => vi.advanceTimersByTime((900 - 30) * 1000));
    expect(result.current.secondsLeft).toBe(30);
    act(() => result.current.stillHere());
    act(() => vi.advanceTimersByTime(60 * 1000));
    expect(result.current.secondsLeft).toBeNull();
    expect(onTimeout).not.toHaveBeenCalled();
  });
});
