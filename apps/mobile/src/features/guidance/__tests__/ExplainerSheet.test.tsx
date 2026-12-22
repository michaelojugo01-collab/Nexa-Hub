import { screen } from '@testing-library/react-native';

import { publicApi, mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { useFlagOverrides } from '@/lib/flags';
import { renderWithProviders } from '@/test/render';
import { resetAppState } from '@/test/session-helpers';

import { ExplainerSheet } from '../ExplainerSheet';

jest.mock('@/lib/config', () => require('@/test/mock-config'));

describe('ExplainerSheet', () => {
  beforeEach(async () => {
    await resetAppState();
    await mockServer!.reset();
    useFlagOverrides.setState({ overrides: {} });
  });
  afterEach(() => useFlagOverrides.setState({ overrides: {} }));

  it('asks again for an explainer the cached document does not have yet (flag turned on)', async () => {
    // Cached while the tips flag was off: no "tips and fees" explainer in it.
    const before = await publicApi.getExplainers();
    expect(before.explainers.some((e) => e.id === 'tips_and_fees')).toBe(false);
    queryClient.setQueryData(queryKeys.explainers, before);

    useFlagOverrides.setState({ overrides: { tips: true } });
    await renderWithProviders(
      <ExplainerSheet id="tips_and_fees" onClose={() => {}} testID="ex" />,
      {
        queryClient,
      },
    );

    expect(await screen.findByTestId('ex-p0', {}, { timeout: 5_000 })).toBeOnTheScreen();
    expect(screen.queryByTestId('ex-error')).toBeNull();
  });

  it('shows the error only when the server still has no such explainer', async () => {
    queryClient.setQueryData(queryKeys.explainers, await publicApi.getExplainers());
    await renderWithProviders(
      <ExplainerSheet id="tips_and_fees" onClose={() => {}} testID="ex" />,
      {
        queryClient,
      },
    );
    expect(await screen.findByTestId('ex-error', {}, { timeout: 5_000 })).toBeOnTheScreen();
  });
});
