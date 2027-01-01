import { onlineManager } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';

import { mockEvents } from '@/lib/api/client';
import { useDoorStore } from '@/features/events/door/door-store';
import { hrefFor } from '@/features/notifications/targets';
import { useFlagOverrides } from '@/lib/flags';
import { elapse, openApp, resetEarnerTest, T } from '@/test/earner-helpers';
import { signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const EVENT = 'evt_fx_live';
const camera = (
  jest.requireMock('expo-camera') as {
    __camera: { scan: (t: string) => void; state: { permission: object } };
  }
).__camera;
const press = async (id: string) => fireEvent.press(await screen.findByTestId(id, {}, T));
const see = (id: string) => screen.findByTestId(id, {}, T);
const scan = async (key: string) => {
  const codes = await mockEvents!.dev.codes(EVENT);
  const token = codes.find((c) => c.key.startsWith(key))!.token;
  await act(async () => camera.scan(token));
  await elapse(300);
};

describe('check-in mode (R15 Part B)', () => {
  beforeEach(async () => {
    await resetEarnerTest();
    useDoorStore.setState({ doors: {} });
    useFlagOverrides.getState().setOverride('events', true);
    camera.state.permission = { granted: true, canAskAgain: true };
  });
  afterEach(async () => {
    await act(async () => {
      onlineManager.setOnline(true);
    });
    resetEarnerTest.flags();
  });

  it('a helper finds the door, downloads the list and scans: yes, then already in', async () => {
    await signInAs('+2348066660000');
    await openApp('/tickets');
    await press('tickets-door');
    await elapse(600);
    await press(`door-event-${EVENT}`);
    await elapse(600);
    expect(await see('door-count')).toHaveTextContent(/\d+ of \d+ in/);
    await press('door-download');
    await waitFor(
      () => expect(screen.getByTestId('door-offline-state')).toHaveTextContent(/Ready for offline/),
      T,
    );
    await press('door-scan');
    await elapse(600);
    await see('scan-camera');
    await scan('good');
    expect(await see('door-result-valid')).toBeOnTheScreen();
    expect(screen.getByTestId('door-result-name')).toBeOnTheScreen();
    await press('door-result-next');
    await elapse(4200);
    await scan('used');
    expect(await see('door-result-already_used')).toBeOnTheScreen();
    await press('door-result-next');
  });

  it('finds a guest by name without network, and asks before checking them in', async () => {
    await signInAs('+2348031234567');
    await openApp(`/tickets/door/${EVENT}/find`);
    await fireEvent.press(await screen.findByText('Download for offline', {}, T));
    await see('find-text');
    const pack = useDoorStore.getState().doors[EVENT]!.pack!;
    const guest = pack.tickets.find((t) => t.state === 'valid')!;
    await act(async () => onlineManager.setOnline(false));
    await fireEvent.changeText(screen.getByTestId('find-text'), guest.code.toLowerCase());
    await press(`find-${guest.id}`);
    await elapse(700);
    await press('find-confirm');
    expect(await see('door-result-valid')).toBeOnTheScreen();
    expect(screen.getByTestId('door-result-offline')).toBeOnTheScreen();
    expect(useDoorStore.getState().doors[EVENT]!.waiting).toHaveLength(1);
  });

  it('asks for the camera with our card first; names still work without it', async () => {
    camera.state.permission = { granted: false, canAskAgain: false };
    await signInAs('+2348031234567');
    await openApp(`/tickets/door/${EVENT}/scan`);
    await fireEvent.press(await screen.findByText('Turn on the camera', {}, T));
    await elapse(700);
    expect(await see('scan-primer-settings')).toBeOnTheScreen();
    await press('scan-primer-instead');
    await elapse(700);
    expect(await see('find-screen')).toBeOnTheScreen();
  });

  it('notifications about the door open it; with events off there is no trace', async () => {
    expect(hrefFor({ type: 'event_door', id: EVENT })).toBe(`/tickets/door/${EVENT}`);
    useFlagOverrides.getState().setOverride('events', false);
    await signInAs('+2348031234567');
    await openApp(`/tickets/door/${EVENT}`);
    expect(screen.queryByTestId('door-screen')).toBeNull();
  });
});
