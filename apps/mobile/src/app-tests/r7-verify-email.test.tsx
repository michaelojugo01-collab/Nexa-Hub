import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { api, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

const AMAKA = '+2348077770000';
const T = { timeout: 10_000 };

describe('student verification by school email (R7)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    useFlagOverrides.setState({ overrides: { studentMarketplace: true } });
  });

  afterEach(async () => {
    await act(async () => {});
    useFlagOverrides.setState({ overrides: {} });
  });

  it('asks for age, handles an unknown school, checks the code and shows the badge', async () => {
    await signInAs(AMAKA);
    await renderRouter('./src/app', { initialUrl: '/' });
    await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
    await act(async () => appRouter.push('/account/student-verification'));
    await fireEvent.press(await screen.findByTestId('student-verification-email', {}, T));

    // Nothing is sent until the address and the age answer are there.
    await fireEvent.press(await screen.findByTestId('student-email-send', {}, T));
    expect(screen.getByText('Tell us whether you’re 18 or older.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('adult-no'));
    expect(screen.getByTestId('adult-under-note')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('adult-yes'));

    const field = 'student-email-input-field';
    await fireEvent.changeText(screen.getByTestId(field), 'amaka@school.example.com');
    await fireEvent.press(screen.getByTestId('student-email-send'));
    expect(await screen.findByTestId('student-email-use-id', {}, T)).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId(field), 'amaka@live.unilag.edu.ng');
    await fireEvent.press(screen.getByTestId('student-email-send'));
    // Only the masked address shows on the code step.
    await screen.findByTestId('student-email-code', {}, T);
    expect(screen.queryByText(/amaka@live/)).toBeNull();
    await fireEvent.changeText(screen.getByTestId('student-code-input'), '000000');
    expect(await screen.findByTestId('student-code-notice', {}, T)).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('student-code-input'), '123456');

    expect(await screen.findByTestId('student-verification-verified', {}, T)).toBeTruthy();
    expect(screen.getByTestId('student-verification-badge')).toBeTruthy();
    expect((await api.getStudentVerification()).status).toBe('verified');
    // The address isn't kept in the query or mutation caches.
    const kept = JSON.stringify([
      queryClient
        .getQueryCache()
        .getAll()
        .map((q) => q.state.data),
      queryClient
        .getMutationCache()
        .getAll()
        .map((m) => m.state.variables),
    ]);
    expect(kept).not.toContain('amaka@live');
  });
});
