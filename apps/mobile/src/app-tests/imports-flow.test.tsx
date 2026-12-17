import { router as appRouter } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import * as DocumentPicker from 'expo-document-picker';
import { IMPORT_CSV_MESSY, IMPORT_CSV_OVER_LIMIT, utf8Bytes } from '@nexa/mocks';

import { mockImports, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { resetAppState, signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));
jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.setTimeout(90_000);

/**
 * R2 import flow (products): choose a CSV → the server's column matches and first rows →
 * the server's counts → the job → the result. The app never parses the file or a price.
 */
const AMAKA = '+2348077770000';
const T = { timeout: 10_000 };
const pick = DocumentPicker.getDocumentAsync as jest.Mock;

/** The picker hands back a file; the app's mock uploader reads its bytes. */
function willPick(name: string, csv: string, mimeType = 'text/csv') {
  const bytes = utf8Bytes(csv);
  pick.mockResolvedValueOnce({
    canceled: false,
    assets: [
      {
        uri: `file:///cache/${name}`,
        name,
        mimeType,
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

describe('imports flow (R2)', () => {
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
    mockImports!.jobMs = 0;
  });

  it('flag off: the import screen says it isn’t available', async () => {
    await signInAs(AMAKA);
    await openApp('/seller/imports/new');
    expect(await screen.findByTestId('imports-off', {}, T)).toBeTruthy();
  });

  it('messy file: server matches, categories, counts, then drafts', async () => {
    useFlagOverrides.getState().setOverride('imports', true);
    await signInAs(AMAKA);
    await openApp('/seller/imports/new');
    expect(await screen.findByTestId('import-start-headline', {}, T)).toHaveTextContent(
      'Your listings in about a minute. Files you re-upload.',
    );
    expect(await screen.findByTestId('import-source-selar-unconfirmed', {}, T)).toBeTruthy();
    expect(screen.queryByTestId('import-source-nexa_template-unconfirmed')).toBeNull();
    await fireEvent.press(screen.getByTestId('import-source-gumroad'));
    expect(screen.getByTestId('import-source-note')).toHaveTextContent(/Unconfirmed preset/);

    willPick('my-shop.csv', IMPORT_CSV_MESSY);
    await fireEvent.press(screen.getByTestId('import-choose-file'));

    // Step 2: the server's matches and first rows.
    expect(await screen.findByTestId('import-map-detected', {}, T)).toHaveTextContent(
      '15 rows · UTF-8 · separated by semicolons',
    );
    expect(screen.getByTestId('import-map-field-title-column')).toHaveTextContent('Product Name');
    expect(screen.getByTestId('import-map-field-tags-column')).toHaveTextContent('Not in my file');
    expect(screen.getByTestId('import-map-categories')).toHaveTextContent(
      /Betting tips.*Will be skipped/,
    );
    expect(screen.getByTestId('import-sample-2')).toHaveTextContent(
      /Ankara Sewing Patterns.*₦5,000/,
    );

    // Map "Notes" to tags through the column sheet: the server answers with a new preview.
    await fireEvent.press(screen.getByTestId('import-map-field-tags'));
    await elapse(600);
    await fireEvent.press(await screen.findByTestId('import-map-column-Notes', {}, T));
    await waitFor(() =>
      expect(screen.getByTestId('import-map-field-tags-column')).toHaveTextContent('Notes'),
    );

    // Choose a category for "Crafts".
    const crafts = screen.getByTestId('import-map-category-row-4');
    expect(crafts).toHaveTextContent(/Crafts.*No match/);
    await fireEvent.press(crafts);
    await elapse(600);
    await fireEvent.press(await screen.findByTestId('import-map-category-art', {}, T));
    await waitFor(() =>
      expect(screen.getByTestId('import-map-category-row-4')).toHaveTextContent(
        /Art & illustration/,
      ),
    );

    // Step 3: the server's counts and the rows to know about.
    await fireEvent.press(screen.getByTestId('import-map-next'));
    expect(await screen.findByTestId('import-check-imported', {}, T)).toHaveTextContent(/^4Ready/);
    expect(screen.getByTestId('import-check-attention')).toHaveTextContent(/^3Need/);
    expect(screen.getByTestId('import-check-skipped')).toHaveTextContent(/^8Will/);
    expect(await screen.findByTestId('import-row-6', {}, T)).toHaveTextContent(
      /Mini Sticker Pack.*Skipped.*The price is below ₦100, the minimum./,
    );
    expect(screen.getByTestId('import-row-7')).toHaveTextContent(
      /Memberships aren’t available yet./,
    );
    expect(screen.getByTestId('import-row-11')).toHaveTextContent(
      /Portrait Lightroom Presets.*Needs attention.*The price is in USD. Set the naira price./,
    );
    expect(screen.getByTestId('import-check-confirm')).toHaveTextContent(/Import 7 products/i);

    await fireEvent.press(screen.getByTestId('import-check-confirm'));
    expect(await screen.findByTestId('import-result-summary', {}, T)).toHaveTextContent(
      '7 drafts, 8 skipped',
    );
    // The report asks for the rows again: drafts now exist, so the server gives fix buttons.
    expect(await screen.findByTestId('import-row-11-fix', {}, T)).toHaveTextContent(
      /Set naira price/i,
    );
    const [imp] = (await mockImports!.adminList({})).filter(
      (i) => i.store.handle === 'amakaskincare',
    );
    expect(imp).toMatchObject({ status: 'completed' });
  });

  it('file errors show the server’s words', async () => {
    useFlagOverrides.getState().setOverride('imports', true);
    await signInAs(AMAKA);
    await openApp('/seller/imports/new');
    await screen.findByTestId('import-source-nexa_template', {}, T);
    willPick('big.csv', IMPORT_CSV_OVER_LIMIT);
    await fireEvent.press(screen.getByTestId('import-choose-file'));
    expect(await screen.findByTestId('import-upload-error-message', {}, T)).toHaveTextContent(
      'This file has 600 rows. The most is 500 at a time: split it into smaller files.',
    );
    expect(screen.getByTestId('import-choose-file')).toHaveTextContent(/Choose another file/i);
    willPick(
      'shop.xlsx',
      'not really',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    await fireEvent.press(screen.getByTestId('import-choose-file'));
    await waitFor(() =>
      expect(screen.getByTestId('import-upload-error-message')).toHaveTextContent(
        /This isn’t a CSV file/,
      ),
    );
  });

  it('a running import shows the server’s progress and can be cancelled', async () => {
    useFlagOverrides.getState().setOverride('imports', true);
    mockImports!.jobMs = 60_000;
    await signInAs(AMAKA);
    await openApp('/seller/imports/new');
    await screen.findByTestId('import-source-nexa_template', {}, T);
    willPick('my-shop.csv', IMPORT_CSV_MESSY);
    await fireEvent.press(screen.getByTestId('import-choose-file'));
    await screen.findByTestId('import-map-detected', {}, T);
    await fireEvent.press(screen.getByTestId('import-map-next'));
    await screen.findByTestId('import-check-imported', {}, T);
    await fireEvent.press(screen.getByTestId('import-check-confirm'));
    expect(await screen.findByTestId('import-running-leave', {}, T)).toHaveTextContent(
      'You can leave this screen. We’ll let you know when it’s ready.',
    );
    await elapse(8_000);
    await waitFor(() =>
      expect(screen.getByTestId('import-running-count')).toHaveTextContent(/^\d+ of 15 rows$/),
    );
    await fireEvent.press(screen.getByTestId('import-running-cancel'));
    await elapse(600);
    await fireEvent.press(await screen.findByTestId('import-cancel-yes', {}, T));
    expect(await screen.findByTestId('import-result-summary', {}, T)).toHaveTextContent(
      /^Cancelled:/,
    );
  });
});
