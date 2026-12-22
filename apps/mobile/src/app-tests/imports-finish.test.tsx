import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { IMPORT_CSV_FOREIGN, utf8Bytes } from '@nexa/mocks';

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

async function elapse(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

describe('finish imported products (R2)', () => {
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

  it('to-do list: suggested price only on a tap, bulk price, publish through F4 checks', async () => {
    await signInAs(AMAKA);
    const id = await finishedImport(IMPORT_CSV_FOREIGN, 'foreign.csv');
    const [planner] = (await api.getImportTodo(id)).data.filter(
      (t) => t.title === 'Notion Life Planner',
    );
    await openApp(`/seller/imports/${id}/finish`);
    expect(await screen.findByTestId('import-finish-progress', {}, T)).toHaveTextContent(
      '0 of 6 ready to publish',
    );
    const card = `import-todo-${planner!.productId}`;
    expect(screen.getByTestId(`${card}-price`)).toHaveTextContent(/No naira price yet/);
    expect(screen.getByTestId(`${card}-suggested`)).toHaveTextContent(
      /Suggested from a recent rate. Check it.*Use ₦20,800/,
    );
    expect(screen.getByTestId(`${card}-fix-naira_price`)).toHaveTextContent(/Set the naira price/i);

    // Only the seller's tap applies the server's suggestion.
    await fireEvent.press(screen.getByTestId(`${card}-use-suggested`));
    expect(await screen.findByTestId('import-result-text', {}, T)).toHaveTextContent(/updated/);
    await elapse(600);
    await fireEvent.press(screen.getByTestId('import-finish-result-close'));
    await waitFor(() => expect(screen.getByTestId(`${card}-price`)).toHaveTextContent(/₦20,800/));

    // Select two, set one price for both: the server checks the minimum.
    const others = (await api.getImportTodo(id)).data.filter(
      (t) => t.productId !== planner!.productId,
    );
    for (const t of others.slice(0, 2)) {
      await fireEvent.press(screen.getByTestId(`import-todo-${t.productId}-select`));
    }
    expect(screen.getByTestId('import-finish-selected')).toHaveTextContent('2 selected');
    await fireEvent.press(screen.getByTestId('import-finish-set-price'));
    await elapse(600);
    await fireEvent.changeText(
      await screen.findByTestId('import-finish-price-input-field', {}, T),
      '50',
    );
    await fireEvent.press(screen.getByTestId('import-finish-price-save'));
    expect(await screen.findByTestId('import-finish-result', {}, T)).toHaveTextContent(/₦100/);
    await elapse(600);
    await fireEvent.press(screen.getByTestId('import-finish-result-close'));
    await fireEvent.press(screen.getByTestId('import-finish-set-price'));
    await elapse(600);
    await fireEvent.changeText(
      await screen.findByTestId('import-finish-price-input-field', {}, T),
      '2500',
    );
    await fireEvent.press(screen.getByTestId('import-finish-price-save'));
    expect(await screen.findByTestId('import-result-text', {}, T)).toHaveTextContent(
      '2 products updated',
    );
    await elapse(600);
    await fireEvent.press(screen.getByTestId('import-finish-result-close'));
    await waitFor(() =>
      expect(screen.getByTestId(`import-todo-${others[0]!.productId}-price`)).toHaveTextContent(
        /₦2,500/,
      ),
    );

    // Publish selected: the normal F4 publish refuses a draft without its file.
    expect(screen.getByTestId('import-finish-publish')).toHaveTextContent(
      /Publish selected \(2\)/i,
    );
    await fireEvent.press(screen.getByTestId('import-finish-publish'));
    expect(await screen.findByTestId('import-finish-result', {}, T)).toBeTruthy();
    expect(screen.getByTestId('import-result-text')).toHaveTextContent('2 not ready yet');
    const still = await api.getImportTodo(id);
    expect(still.data).toHaveLength(6);
  });
});
