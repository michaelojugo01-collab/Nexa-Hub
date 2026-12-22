import { act, screen } from 'expo-router/testing-library';

import { mockEarner } from '@/lib/api/client';
import { allText, amaka, elapse, openApp, resetEarnerTest, T, turnOn } from '@/test/earner-helpers';
import { signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

/** Buyers see a seller's level, never the volume; with the flag off, no trace. */
describe('level badges for buyers (R12)', () => {
  beforeEach(resetEarnerTest);
  afterEach(async () => {
    await act(async () => {});
    resetEarnerTest.flags();
  });

  it('store page and public profile', async () => {
    turnOn();
    await signInAs('+2348055550000');
    await mockEarner!.devAddSale(amaka, 12_345_600);
    await openApp('/store/amakaskincare');
    expect(await screen.findByTestId('store-level', {}, T)).toHaveTextContent('Silver');
    expect(allText(screen.toJSON())).not.toMatch(/123,456|12345600/);
    await openApp.go('/user/amaka');
    expect(await screen.findByTestId('user-level', {}, T)).toHaveTextContent('Silver');
  });

  it('flag off: no badge', async () => {
    await signInAs('+2348055550000');
    await openApp('/store/amakaskincare');
    await screen.findByTestId('store-header', {}, T);
    await elapse(500);
    expect(screen.queryByTestId('store-level')).toBeNull();
  });
});
