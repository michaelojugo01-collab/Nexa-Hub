import * as DocumentPicker from 'expo-document-picker';
import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';

import { mockCampus, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.setTimeout(90_000);

const AMAKA = '+2348077770000';
const T = { timeout: 10_000 };

describe('student verification by ID (R7)', () => {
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

  it('sends the ID for review, waits, and shows why it was turned down', async () => {
    jest.mocked(DocumentPicker.getDocumentAsync).mockResolvedValue({
      canceled: false,
      assets: [{ uri: 'file:///id.jpg', name: 'id.jpg', mimeType: 'image/jpeg', size: 9000 }],
    } as never);
    const session = await signInAs(AMAKA);
    await renderRouter('./src/app', { initialUrl: '/' });
    await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
    await act(async () => appRouter.push('/account/student-verification'));
    await fireEvent.press(await screen.findByTestId('student-verification-id', {}, T));

    await fireEvent.press(await screen.findByTestId('campus-type-polytechnic', {}, T));
    await fireEvent.press(await screen.findByTestId('campus-all-cmp_yabatech', {}, T));
    expect(await screen.findByTestId('student-id-campus-name', {}, T)).toHaveTextContent(/Yaba/);

    // The front of the ID is required.
    await fireEvent.press(screen.getByTestId('student-id-send'));
    expect(screen.getByText('Add a photo of the front of your student ID.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('student-doc-student_id_front-file-pick'));
    expect(await screen.findByTestId('student-doc-student_id_front-added', {}, T)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('adult-yes'));
    await fireEvent.press(screen.getByTestId('student-id-send'));
    expect(await screen.findByTestId('student-verification-pending', {}, T)).toBeTruthy();

    const mine = (await mockCampus!.devPending()).find((p) => p.userId === session.user.id)!;
    await act(async () => void (await mockCampus!.devDecide(mine.id, 'reject')));
    await fireEvent.press(screen.getByTestId('student-verification-refresh'));
    expect(await screen.findByTestId('student-verification-rejected', {}, T)).toHaveTextContent(
      /too blurry/,
    );
    // They can try again, either way.
    expect(screen.getByTestId('student-verification-email')).toBeTruthy();
  });
});
