import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { api, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(120_000);

const ADAEZE = '+2348031234567';
const TEMI = '+2348081110000';
const T = { timeout: 10_000 };
const O = 'delivery-fields-option-0';

async function openApp(url: string) {
  await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
}

const press = async (id: string) => fireEvent.press(await screen.findByTestId(id, {}, T));

async function elapse(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

async function openDelivery() {
  await press('physical-next');
  await screen.findByTestId('physical-details', {}, T);
  await press('physical-next');
  await screen.findByTestId('delivery-fields', {}, T);
}

describe('campus delivery for student sellers (R7)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    useFlagOverrides.setState({ overrides: { studentMarketplace: true, physicalProducts: true } });
  });

  afterEach(async () => {
    await act(async () => {});
    useFlagOverrides.setState({ overrides: {} });
  });

  it('a verified student picks points, suggests one, and sets hostels with a fee', async () => {
    await signInAs(TEMI);
    await openApp('/seller/products/prd_c02');
    await openDelivery();

    // Pickup points: the server's list, and a suggestion that waits for approval.
    await press(`${O}-kind-campus_pickup`);
    await screen.findByTestId(`${O}-points-pp_unilag_library`, {}, T);
    await press(`${O}-points-suggest`);
    await elapse(700);
    await fireEvent.changeText(
      await screen.findByTestId(`${O}-points-sheet-name-field`, {}, T),
      'Faculty of Arts car park',
    );
    await press(`${O}-points-sheet-kind-faculty`);
    await press(`${O}-points-sheet-send`);
    await elapse(700);
    expect(await screen.findByText(/Waiting for approval/, {}, T)).toBeTruthy();

    // Hostel delivery as well: names only, with the seller's fee.
    await press(`${O.replace('0', '1')}-kind-hostel_delivery`);
    await fireEvent.changeText(
      screen.getByTestId('delivery-fields-option-1-hostels-name-field'),
      'Kofo Hall',
    );
    await press('delivery-fields-option-1-hostels-add');
    await fireEvent.changeText(screen.getByTestId('delivery-fields-option-1-fee-field'), '700');
    await press('physical-next');
    await elapse(500);

    const saved = (await api.getOwnProduct('prd_c02')).physical!.delivery.options;
    const pickup = saved.find((o) => o.kind === 'campus_pickup')!;
    expect(pickup.pickupPointIds).toHaveLength(3);
    expect(pickup.fee).toBeNull();
    const hostel = saved.find((o) => o.kind === 'hostel_delivery')!;
    expect(hostel.hostels?.campusId).toBe('cmp_unilag');
    expect(hostel.hostels?.hostels).toContain('Kofo Hall');
    expect(hostel.fee?.amountKobo).toBe(70_000);
  });

  it('other sellers never see campus options', async () => {
    await signInAs(ADAEZE);
    await openApp('/seller/products/prd_p01');
    await openDelivery();
    expect(screen.queryByTestId(`${O}-kind-campus_pickup`)).toBeNull();
    expect(screen.queryByText('Hostel delivery')).toBeNull();
  });
});
