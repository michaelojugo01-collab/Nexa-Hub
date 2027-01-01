import { act, fireEvent, screen, waitFor } from 'expo-router/testing-library';

import { api, mockEvents } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { elapse, openApp, resetEarnerTest, T } from '@/test/earner-helpers';
import { signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const ADAEZE = '+2348031234567';
const AMAKA = '+2348077770000';
const NGOZI = '+2348044440000';
const on = (...keys: ('events' | 'eventTransfers' | 'studentMarketplace')[]) =>
  (['events', ...keys] as const).forEach((k) => useFlagOverrides.getState().setOverride(k, true));
const press = async (id: string) => fireEvent.press(await screen.findByTestId(id, {}, T));
const type = async (id: string, text: string) =>
  fireEvent.changeText(await screen.findByTestId(id, {}, T), text);
const see = (id: string) => screen.findByTestId(id, {}, T);

describe('hosting events (R15)', () => {
  beforeEach(resetEarnerTest);
  afterEach(async () => {
    await act(async () => {});
    resetEarnerTest.flags();
  });

  it('a first event, every step, goes to Nexa before anyone sees it', async () => {
    on();
    await signInAs(AMAKA);
    await openApp('/seller/events/new');
    await press('new-event-online');
    expect(screen.getByTestId('new-event-next')).toBeDisabled();
    await press('organiser-terms-tick');
    await press('new-event-next');
    // Problems show after Continue, in the server's words, not while typing for the first time.
    await see('event-editor-title');
    expect(screen.queryByText('Give your event a name.')).toBeNull();
    await press('event-editor-next');
    expect((await screen.findAllByText('Give your event a name.', {}, T)).length).toBeGreaterThan(
      0,
    );
    await type('event-editor-title', 'Crochet with me');
    await press('event-editor-category-workshops');
    await type('event-editor-description', 'Two hours online. We make one small bag together.');
    const mine = (await api.listMyEvents()).data[0]!;
    await act(async () => {
      const { upload } = await api.addEventImage(mine.id, {
        kind: 'cover',
        contentType: 'image/jpeg',
        sizeBytes: 1000,
      });
      await mockEvents!.receiveImage(upload.uploadId, 'file:///cover.jpg');
      await queryClient.invalidateQueries();
    });
    await press('event-editor-next');
    await see('event-editor-platform');
    await type('event-editor-platform', 'Google Meet');
    await type('event-editor-link', 'https://meet.google.com/abc-defg-hij');
    await type('event-editor-capacity', '30');
    for (const [field, hour] of [
      ['starts', '18'],
      ['ends', '20'],
    ] as const) {
      await press(`event-editor-${field}`);
      await elapse(700);
      if (field === 'starts') await press('calendar-next');
      const month = (await screen.findAllByTestId(/^calendar-day-.*-20$/, {}, T))[0]!;
      await fireEvent.press(month);
      await press(`event-editor-${field}-hour-${hour}`);
      await press(`event-editor-${field}-done`);
      await elapse(700);
    }
    await press('event-editor-next');
    await type('ticket-form-name', 'Free place');
    await fireEvent(await see('ticket-form-free'), 'valueChange', true);
    await type('ticket-form-quantity', '30');
    await press('event-editor-next');
    await press('event-editor-policy-no_refunds');
    await press('event-editor-next');
    await see('event-editor-names');
    await press('event-editor-next');
    expect(await see('event-review-rule')).toHaveTextContent(/first event/i);
    await waitFor(() => expect(screen.getByTestId('event-editor-next')).toBeEnabled(), T);
    await press('event-editor-next');
    expect(await see('my-event-state')).toHaveTextContent(/review/i);
    await expect(api.getEvent(mine.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    // Nexa says yes: on sale, and the join link is still not in the public page's data.
    await act(async () => void (await mockEvents!.devReview(mine.id, 'approve', null)));
    expect(JSON.stringify(await api.getEvent(mine.id))).not.toContain('meet.google.com');
  });

  it('sales are the server’s figures; pausing stops sales at once', async () => {
    on();
    await signInAs(ADAEZE);
    await openApp('/seller/events/evt_fx_design_night');
    const { sales } = await api.getMyEvent('evt_fx_design_night');
    expect(await see('my-event-sold')).toHaveTextContent(sales!.label);
    await press('my-event-pause');
    await see('my-event-resume');
    expect((await api.getEvent('evt_fx_design_night')).canBuy).toBe(false);
  });

  it('promo codes: a name can’t be used twice, and a code can be stopped', async () => {
    on();
    await signInAs(ADAEZE);
    await openApp('/seller/events/evt_fx_design_night/promo-codes');
    await press('promo-new');
    await elapse(700);
    await type('promo-code', 'KAYA10');
    await type('promo-percent', '20');
    await press('promo-save');
    expect(await see('promo-error')).toHaveTextContent(/already have a code/i);
    await type('promo-code', 'FRIENDS20');
    await press('promo-save');
    expect(await see('promo-FRIENDS20')).toHaveTextContent(/20% off/);
    await elapse(900);
    await press('promo-FRIENDS20-edit');
    await elapse(700);
    await fireEvent(await see('promo-active'), 'valueChange', false);
    await press('promo-save');
    await waitFor(
      () => expect(screen.getByTestId('promo-FRIENDS20-state')).toHaveTextContent(/Off/),
      T,
    );
  });

  it('Nexa’s note shows on the draft; someone without a store is told what to do', async () => {
    on();
    await signInAs(ADAEZE);
    await openApp('/seller/events/evt_fx_changes');
    expect(await see('my-event-note')).toHaveTextContent(/address/);
    await resetEarnerTest();
    on();
    await signInAs(NGOZI);
    await openApp('/seller/events/new');
    expect(await see('new-event-block')).toBeOnTheScreen();
    expect(screen.getByTestId('new-event-open-store')).toBeOnTheScreen();
  });
});
