import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { IMPORT_CSV_MESSY, utf8Bytes } from '@nexa/mocks';

import { shareImportFile } from '@/features/imports/import-file';
import { api, mockImports, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.mock('@/features/imports/import-file', () => ({ shareImportFile: jest.fn() }));
jest.setTimeout(90_000);

/**
 * R2 report and "Finish your imported products": the server's outcomes, reasons, fix steps,
 * to-do list, suggested prices and publish results. The app never converts or decides.
 */
const AMAKA = '+2348077770000';
const T = { timeout: 10_000 };

/** A finished import made through the API, as the flow screens would make it. */
async function finishedImport(csv: string, name: string) {
  const bytes = utf8Bytes(csv);
  const ticket = await api.requestImportUpload({
    kind: 'products',
    fileName: name,
    contentType: 'text/csv',
    sizeBytes: bytes.length,
    consentId: null,
  });
  await mockImports!.receiveUpload(ticket.uploadId, bytes);
  const imp = await api.startImport(
    { kind: 'products', uploadId: ticket.uploadId, source: null, consentId: null },
    `k-start-${name}`,
  );
  const done = await api.confirmImport(imp.id, imp.version, `k-confirm-${name}`);
  return done.id;
}

async function openApp(url: string) {
  const rendered = await renderRouter('./src/app', { initialUrl: '/' });
  await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
  await act(async () => appRouter.push(url as never));
  return rendered;
}

describe('import report and to-do list (R2)', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    useFlagOverrides.setState({ overrides: {} });
    useFlagOverrides.getState().setOverride('imports', true);
    (shareImportFile as jest.Mock).mockReset().mockResolvedValue(undefined);
  });

  afterEach(async () => {
    await act(async () => {});
    useFlagOverrides.setState({ overrides: {} });
  });

  it('report: tabs by outcome, the server’s reasons, a fix button and the download', async () => {
    await signInAs(AMAKA);
    const id = await finishedImport(IMPORT_CSV_MESSY, 'messy.csv');
    await openApp(`/seller/imports/${id}`);
    expect(await screen.findByTestId('import-result-summary', {}, T)).toHaveTextContent(
      /drafts, .* skipped/,
    );
    // Needs attention opens first; the USD row keeps its original price, never converted.
    const usd = await screen.findByTestId('import-row-11', {}, T);
    expect(usd).toHaveTextContent(/The price is in USD. Set the naira price./);
    expect(usd).toHaveTextContent(/Price in your file: \$/);
    expect(screen.getByTestId('import-todo-progress')).toHaveTextContent(/of \d+ ready to publish/);
    expect(screen.getByTestId('import-finish-open')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('import-report-tab-skipped'));
    expect(await screen.findByTestId('import-row-6', {}, T)).toHaveTextContent(
      /Mini Sticker Pack.*The price is below ₦100, the minimum./,
    );
    expect(screen.queryByTestId('import-row-6-fix')).toBeNull();

    await fireEvent.press(screen.getByTestId('import-report-download'));
    await waitFor(() => expect(shareImportFile).toHaveBeenCalledTimes(1));
    expect((shareImportFile as jest.Mock).mock.calls[0][0]).toMatchObject({
      url: expect.stringContaining('/imports/reports/'),
    });

    // The fix button opens the F4 editor at the server's step.
    await fireEvent.press(screen.getByTestId('import-report-tab-needs_attention'));
    await fireEvent.press(await screen.findByTestId('import-row-11-fix', {}, T));
    expect(await screen.findByTestId('editor-step-label', {}, T)).toBeTruthy();
  });
});
