import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { api, mockDisputes, mockServer } from '@/lib/api/client';
import { useFunnelLog } from '@/lib/events/funnel-log';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(60_000);

const CHIDI = '+2348055550000';

async function find(id: string) {
  return screen.findByTestId(id, {}, { timeout: 10_000 });
}

let taps = 0;
async function tap(id: string) {
  taps += 1;
  await fireEvent.press(await find(id));
}

async function elapse(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

describe('Library ⋯ → Report a problem (Phase 5 shortcut)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    useFunnelLog.getState().clear();
    taps = 0;
  });

  afterEach(async () => {
    await act(async () => {});
  });

  it('reports a problem from the Library: ⋯ → Report a problem → reason → Send', async () => {
    await signInAs(CHIDI);
    const items = (await api.listLibrary({ limit: 50 })).data;
    const noOrder = items.find((i) => i.orderId === null)!;
    expect(noOrder).toBeTruthy();

    await renderRouter('./src/app', { initialUrl: '/' });
    await waitFor(() => expect(useAuthStore.getState().status).toBe('signedIn'));
    await screen.findByTestId('home-screen', {}, { timeout: 10_000 });
    await act(async () => appRouter.push('/library'));

    // An item no order granted has only "Report this content".
    await fireEvent.press(await find(`library-row-${noOrder.id}-more`));
    await elapse(600);
    expect(await find('library-item-sheet-report')).toBeOnTheScreen();
    expect(screen.queryByTestId('library-item-sheet-problem')).toBeNull();
    await fireEvent.press(screen.getByTestId('library-item-sheet-report'));
    await elapse(600);
    await act(async () => appRouter.back());
    await act(async () => appRouter.push('/library'));

    await tap('library-row-ent_f01-more');
    await elapse(600);
    expect(await find('library-item-sheet-problem')).toHaveTextContent(/Report a problem/);
    await tap('library-item-sheet-problem');
    expect(await find('report-problem')).toBeOnTheScreen();
    await tap('report-reason-cant_open');
    await waitFor(() => expect(screen.getByTestId('report-problem-send')).toBeEnabled());
    await tap('report-problem-send');
    expect(await find('report-problem-sent')).toBeOnTheScreen();
    expect(taps).toBe(4);

    const mine = (await mockDisputes!.allDisputes()).filter((d) => d.orderId === 'ord_fx_c_inside');
    expect(mine).toHaveLength(1);
    const events = useFunnelLog.getState().entries.map((e) => [e.event, e.props]);
    expect(events).toContainEqual([
      'report_problem_started',
      { orderId: 'ord_fx_c_inside', entry: 'library_menu' },
    ]);
    expect(events).toContainEqual([
      'report_problem_sent',
      { orderId: 'ord_fx_c_inside', entry: 'library_menu' },
    ]);
  });
});
