import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { IMPORT_CSV_CUSTOMERS, utf8Bytes } from '@nexa/mocks';

import { api, mockImports, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.setTimeout(90_000);

/**
 * R2 invite: the server's email preview (sender "via Nexa", unsubscribe line), a second
 * consent, one send, the server's result. The mock never sends real email.
 */
const AMAKA = '+2348077770000';
const T = { timeout: 10_000 };

async function customerImport() {
  const text = await api.getImportConsentText('customer_upload');
  const consent = await api.recordImportConsent({
    purpose: 'customer_upload',
    textVersion: text.version,
    confirmed: true,
    importId: null,
  });
  const bytes = utf8Bytes(IMPORT_CSV_CUSTOMERS);
  const ticket = await api.requestImportUpload({
    kind: 'customers',
    fileName: 'customers.csv',
    contentType: 'text/csv',
    sizeBytes: bytes.length,
    consentId: consent.id,
  });
  await mockImports!.receiveUpload(ticket.uploadId, bytes);
  const imp = await api.startImport(
    { kind: 'customers', uploadId: ticket.uploadId, source: null, consentId: consent.id },
    'k-start-customers',
  );
  return (await api.confirmImport(imp.id, imp.version, 'k-confirm-customers')).id;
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

describe('invite imported customers (R2)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    useFlagOverrides.setState({ overrides: {} });
    for (const f of ['imports', 'importCustomers', 'importInvites'] as const) {
      useFlagOverrides.getState().setOverride(f, true);
    }
  });

  afterEach(async () => {
    await act(async () => {});
    useFlagOverrides.setState({ overrides: {} });
  });

  it('preview → second consent → one send → the server’s result', async () => {
    await signInAs(AMAKA);
    const id = await customerImport();
    await openApp(`/seller/imports/${id}`);
    await fireEvent.press(await screen.findByTestId('import-invite-open', {}, T));

    expect(await screen.findByTestId('import-invite-from', {}, T)).toHaveTextContent(
      /\(via Nexa\)$/,
    );
    expect(screen.getByTestId('import-invite-unsubscribe')).toHaveTextContent(/Unsubscribe/);
    expect(screen.getByTestId('import-invite-count')).toHaveTextContent('Goes to 5 customers');
    expect(mockImports!.sentEmails()).toHaveLength(0);

    await fireEvent.press(screen.getByTestId('import-invite-send'));
    await elapse(600);
    expect(await screen.findByTestId('import-invite-consent', {}, T)).toHaveTextContent(
      /Before you send the invite/,
    );
    expect(screen.getByTestId('import-invite-send-now')).toBeDisabled();
    await fireEvent.press(screen.getByTestId('import-invite-consent-confirm'));
    await fireEvent.press(screen.getByTestId('import-invite-send-now'));

    expect(await screen.findByTestId('import-invite-sent-count', {}, T)).toHaveTextContent(
      '4 sent',
    );
    expect(screen.getByTestId('import-invite-bounced')).toHaveTextContent(/1 didn’t arrive/);
    expect(screen.queryByTestId('import-invite-send')).toBeNull();
    const sent = mockImports!.sentEmails();
    expect(sent).toHaveLength(5);
    expect(sent.every((e) => e.unsubscribeUrl.includes('/unsubscribe/uns_'))).toBe(true);
  });
});
