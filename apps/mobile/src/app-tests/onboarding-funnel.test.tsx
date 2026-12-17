import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { reportEntry } from '@/features/disputes/ReportProblemScreen';
import { useReturnTo } from '@/features/stores/return-to';
import { track } from '@/lib/analytics';
import { mockServer } from '@/lib/api/client';
import { FUNNEL_LOG_MAX, useFunnelLog } from '@/lib/events/funnel-log';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(30_000);

const steps = () =>
  useFunnelLog
    .getState()
    .entries.filter((e) => e.event === 'onboarding_step_viewed')
    .map((e) => e.props.step);

describe('onboarding funnel events (Phase 5)', () => {
  beforeEach(async () => {
    await resetAppState();
    useAuthStore.setState({ status: 'restoring' });
    await mockServer!.reset();
    useReturnTo.setState({ path: null });
    useFunnelLog.getState().clear();
  });

  afterEach(async () => {
    await act(async () => {});
  });

  it('logs each sign-up screen and the milestones, with no personal data', async () => {
    await renderRouter('./src/app', { initialUrl: '/' });
    await fireEvent.press(await screen.findByTestId('welcome-get-started'));
    await fireEvent.changeText(await screen.findByTestId('phone-input-field'), '0809 333 1212');
    await fireEvent.press(screen.getByTestId('phone-submit'));
    await fireEvent.changeText(await screen.findByTestId('otp-input'), '123456');
    await fireEvent.press(await screen.findByTestId('accept-terms-tick'));
    await fireEvent.press(screen.getByTestId('accept-terms-continue'));
    await fireEvent.press(await screen.findByTestId('intent-option-buy'));
    await fireEvent.changeText(await screen.findByTestId('display-name-input-field'), 'Bola Ade');
    await fireEvent.changeText(screen.getByTestId('username-input-field'), 'bola_funnel');
    expect(await screen.findByText('✓ Available', {}, { timeout: 3000 })).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('username-submit'));
    await fireEvent.press(await screen.findByTestId('interests-skip'));
    await waitFor(() => expect(useAuthStore.getState().onboarding).toBe(false));

    expect(steps()).toEqual(['welcome', 'phone', 'code', 'terms', 'intent', 'name', 'interests']);
    const entries = useFunnelLog.getState().entries;
    const names = entries.map((e) => e.event);
    // The account is verified after the terms and before the intent question.
    const at = (event: string, step?: string) =>
      entries.findIndex((e) => e.event === event && (!step || e.props.step === step));
    expect(at('account_verified')).toBeGreaterThan(at('onboarding_step_viewed', 'terms'));
    expect(at('account_verified')).toBeLessThan(at('onboarding_step_viewed', 'intent'));
    expect(entries.find((e) => e.event === 'account_verified')?.props).toEqual({
      newAccount: true,
    });
    expect(entries.at(-1)).toMatchObject({ event: 'onboarding_finished', props: { next: 'home' } });
    // Times only go forward.
    for (let i = 1; i < entries.length; i++) {
      expect(entries[i]!.at).toBeGreaterThanOrEqual(entries[i - 1]!.at);
    }
    // Never the phone number, the name or the username.
    const text = JSON.stringify(entries);
    expect(text).not.toMatch(/0809|3331212|Bola|bola_funnel/);
  });

  it('keeps only funnel events, and only the latest ones', () => {
    track('follow', { storeId: 'store_1' });
    expect(useFunnelLog.getState().entries).toEqual([]);
    for (let i = 0; i < FUNNEL_LOG_MAX + 5; i++) track('tip_dismissed', { tipId: `t${i}` });
    const entries = useFunnelLog.getState().entries;
    expect(entries).toHaveLength(FUNNEL_LOG_MAX);
    expect(entries.at(-1)?.props).toEqual({ tipId: `t${FUNNEL_LOG_MAX + 4}` });
  });

  it('names where Report a problem was opened from', () => {
    expect(reportEntry(undefined)).toBe('order');
    expect(reportEntry('library')).toBe('library_menu');
    expect(reportEntry('somewhere')).toBe('other');
  });
});
