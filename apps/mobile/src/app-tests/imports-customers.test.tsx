import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import * as DocumentPicker from 'expo-document-picker';
import { IMPORT_CSV_CUSTOMERS, utf8Bytes } from '@nexa/mocks';

import { mockImports, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.setTimeout(90_000);

/**
 * R2 customers (NDPA): the server's consent words come before any upload, nobody is messaged,
 * the list is the seller's alone and the seller can delete it.
 */
const AMAKA = '+2348077770000';
const T = { timeout: 10_000 };
const pick = DocumentPicker.getDocumentAsync as jest.Mock;

function willPick(name: string, csv: string) {
  const bytes = utf8Bytes(csv);
  pick.mockResolvedValueOnce({
    canceled: false,
    assets: [
      {
        uri: `file:///cache/${name}`,
        name,
        mimeType: 'text/csv',
        size: bytes.length,
        file: { arrayBuffer: async () => bytes.buffer.slice(0) },
      },
    ],
  });
}

async function openApp(url: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
  return rendered;
}

async function elapse(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

describe('import customers (R2)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    pick.mockReset();
    useFlagOverrides.setState({ overrides: {} });
  });

  afterEach(async () => {
    await act(async () => {});
    useFlagOverrides.setState({ overrides: {} });
  });

  it('consent first, then upload, the server’s counts, no invite, delete the list', async () => {
    useFlagOverrides.getState().setOverride('imports', true);
    useFlagOverrides.getState().setOverride('importCustomers', true);
    await signInAs(AMAKA);
    // Asking for the customers upload directly lands on consent.
    await openApp('/seller/imports/new?kind=customers');
    expect(await screen.findByTestId('import-consent-text', {}, T)).toHaveTextContent(
      /Before you upload your customers.*Nigeria Data Protection Act/,
    );
    expect(screen.getByTestId('import-consent-text-draft')).toBeTruthy();
    expect(screen.getByTestId('import-consent-next')).toBeDisabled();
    await fireEvent.press(screen.getByTestId('import-consent-text-confirm'));
    await fireEvent.press(screen.getByTestId('import-consent-next'));

    expect(await screen.findByTestId('import-start-headline', {}, T)).toHaveTextContent(
      /Bring the people who already buy from you/,
    );
    await screen.findByTestId('import-source-nexa_template', {}, T);
    willPick('customers.csv', IMPORT_CSV_CUSTOMERS);
    await fireEvent.press(screen.getByTestId('import-choose-file'));
    await screen.findByTestId('import-map-detected', {}, T);
    expect(screen.getByTestId('import-map-field-email-column')).toHaveTextContent('Email Address');
    await fireEvent.press(screen.getByTestId('import-map-next'));
    expect(await screen.findByTestId('import-check-imported', {}, T)).toHaveTextContent(/^5/);
    expect(screen.getByTestId('import-check-skipped')).toHaveTextContent(/^2/);
    expect(screen.getByTestId('import-check-what')).toHaveTextContent(/Nobody is messaged/);
    await fireEvent.press(screen.getByTestId('import-check-confirm'));

    expect(await screen.findByTestId('import-result-summary', {}, T)).toHaveTextContent(
      '5 customers, 2 skipped',
    );
    // Invites are a separate flag: nothing to send here.
    expect(screen.queryByTestId('import-invite-card')).toBeNull();
    expect(await screen.findByTestId('import-report-rows-imported', {}, T)).toHaveTextContent(
      /Bola Ade.*bola@example.com/,
    );
    expect(mockImports!.sentEmails()).toHaveLength(0);
    const user = useAuthStore.getState().user!;
    expect(mockImports!.contactsOf(user.id)).toHaveLength(5);

    await fireEvent.press(screen.getByTestId('import-contacts-delete'));
    await elapse(600);
    await fireEvent.press(await screen.findByTestId('import-contacts-delete-yes', {}, T));
    expect(await screen.findByTestId('import-contacts-deleted', {}, T)).toBeTruthy();
    expect(mockImports!.contactsOf(user.id)).toHaveLength(0);
  });
});
