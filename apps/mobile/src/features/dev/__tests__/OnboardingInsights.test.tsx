import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { noteFunnelEvent, useFunnelLog } from '@/lib/events/funnel-log';
import { useGuidanceDebug } from '@/lib/guidance/debug';
import { useGuidance } from '@/lib/guidance/store';
import { ThemeProvider } from '@/theme/ThemeProvider';

import { FunnelTimer, funnelWords, GuidanceQueue, sinceFirst } from '../OnboardingInsights';

describe('Dev settings → Onboarding: queue and timer (Phase 5)', () => {
  beforeEach(() => {
    useFunnelLog.getState().clear();
    useGuidanceDebug.setState({ last: null });
    useGuidance.setState({ sessionShown: 0, lastShownAt: null, blockers: {} });
  });

  it('shows the funnel events with seconds since the first, and clears', async () => {
    noteFunnelEvent('onboarding_step_viewed', { step: 'welcome' }, 1_000);
    noteFunnelEvent('account_verified', { newAccount: true }, 35_400);
    noteFunnelEvent('onboarding_finished', { next: 'home' }, 61_000);
    await render(
      <ThemeProvider name="light">
        <FunnelTimer />
      </ThemeProvider>,
    );
    expect(screen.getByText('Welcome')).toBeOnTheScreen();
    expect(screen.getByText('Account verified (new)')).toBeOnTheScreen();
    expect(screen.getByText('+34.4 s')).toBeOnTheScreen();
    expect(screen.getByText('+60.0 s')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('dev-funnel-clear'));
    expect(screen.getByTestId('dev-funnel-empty')).toBeOnTheScreen();
  });

  it('shows the budget, the cooldown, what holds tips back and why each tip waits', async () => {
    useGuidance.setState({ sessionShown: 1, lastShownAt: Date.now() - 20_000 });
    useGuidance.getState().block('sheet-1', true);
    await render(
      <ThemeProvider name="dark">
        <GuidanceQueue />
      </ThemeProvider>,
    );
    expect(screen.getByTestId('dev-guidance-session')).toHaveTextContent(
      'Tips this session: 1 of 2',
    );
    expect(screen.getByTestId('dev-guidance-cooldown')).toHaveTextContent(/Cooldown: 4\d s left/);
    expect(screen.getByTestId('dev-guidance-blockers')).toHaveTextContent('Held back by: sheet-1');
    expect(screen.getByTestId('dev-guidance-none')).toBeOnTheScreen();

    await act(async () => {
      useGuidanceDebug.getState().set({
        screen: 'earnings',
        at: Date.now(),
        blockedFlow: false,
        covered: true,
        tips: [
          { id: 'earnings-pending', kind: 'spotlight', why: 'covered' },
          { id: 'search-filters', kind: 'inline', why: null },
        ],
      });
    });
    expect(screen.getByTestId('dev-guidance-tip-earnings-pending')).toHaveTextContent(
      'earnings-pending (spotlight): A sheet, toast or keyboard is up',
    );
    expect(screen.getByTestId('dev-guidance-tip-search-filters')).toHaveTextContent(
      /Would show now/,
    );
    useGuidance.getState().block('sheet-1', false);
  });

  it('words every event and formats offsets', () => {
    expect(funnelWords({ event: 'report_problem_sent', props: { entry: 'library_menu' } })).toBe(
      'Report a problem sent from the Library menu',
    );
    expect(funnelWords({ event: 'product_published', props: { inLaunch: true } })).toBe(
      'First product published (launch)',
    );
    expect(sinceFirst(0, 90_000)).toBe('+90.0 s');
  });
});
