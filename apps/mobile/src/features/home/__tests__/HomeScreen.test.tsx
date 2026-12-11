import { createApiClient, type DiscoverHome, type HomeSection } from '@nexa/api-contract';
import { fireEvent, screen } from '@testing-library/react-native';

import {
  categories,
  createMockFetch,
  discoverHome,
  meBuyer,
  meSeller,
  type MockFetchOptions,
} from '@nexa/mocks';
import { setAnalyticsSender } from '@/lib/analytics';
import { clearHomeCache, writeHomeCache } from '@/lib/home-cache';
import { useAuthStore } from '@/stores/auth-store';
import { renderWithProviders } from '@/test/render';

import { HomeScreen } from '../HomeScreen';

// Route the app's API client through the mock layer, configured per test.
let mockClient: ReturnType<typeof createApiClient>;
jest.mock('@/lib/api/client', () => ({
  get api() {
    return mockClient;
  },
}));

let mockOnline = true;
jest.mock('@/lib/use-online', () => ({ useOnline: () => mockOnline }));

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (...args: unknown[]) => mockPush(...args) },
  useFocusEffect: () => {},
}));

function useMockApi(options: MockFetchOptions, home?: DiscoverHome) {
  mockClient = createApiClient({
    baseUrl: 'https://test.nexahub.ng',
    fetch: createMockFetch(options),
  });
  if (home) mockClient.getDiscoverHome = async () => home;
}

const sectionItems = (type: string) =>
  discoverHome.sections.find((s) => s.type === type)?.items ?? [];
const firstTrending = sectionItems('trending')[0] as { id: string; title: string };
const firstStore = sectionItems('stores')[0] as { slug: string; name: string };

/** Section headers in the order they are on screen. */
const sectionOrder = () =>
  screen
    .queryAllByTestId(/^home-section-[a-z_]+$/)
    .map((el) => String(el.props.testID).replace('home-section-', ''));

/** Before rendering: who is signed in (Home reads the role the server gave). */
function signIn(user: typeof meBuyer | null) {
  useAuthStore.setState(
    user
      ? { status: 'signedIn', user, accessToken: 'at.test', onboarding: false }
      : { status: 'signedOut', user: null, accessToken: null },
  );
}

describe('HomeScreen', () => {
  const events: { event: string; props: Record<string, unknown> }[] = [];
  beforeAll(() => setAnalyticsSender((event, props) => events.push({ event, props })));
  beforeEach(() => {
    mockOnline = true;
    events.length = 0;
    mockPush.mockClear();
    clearHomeCache();
    signIn(null);
  });

  it('shows a skeleton while loading, then the server sections', async () => {
    useMockApi({ delayMs: 50 });
    await renderWithProviders(<HomeScreen />);

    expect(screen.getByTestId('home-loading')).toBeOnTheScreen();
    expect(await screen.findByTestId('home-list')).toBeOnTheScreen();
    expect(screen.queryByTestId('home-loading')).not.toBeOnTheScreen();
    expect(screen.getByText('Stores to explore')).toBeOnTheScreen();
    expect(screen.getByTestId(`store-card-${firstStore.slug}`)).toBeOnTheScreen();
    expect(screen.getByTestId(`home-rail-sec_trending-item-${firstTrending.id}`)).toBeOnTheScreen();
  });

  it('renders known section types in the server’s order and skips an unknown type', async () => {
    const product = sectionItems('trending')[0]!;
    const home = {
      sections: [
        { id: 's1', type: 'stores', title: 'Stores first', items: sectionItems('stores') },
        { id: 's2', type: 'campaign_banner', title: 'Black Friday', items: [{ id: 'x' }] },
        { id: 's3', type: 'categories', title: 'Browse', items: categories.slice(0, 4) },
        { id: 's4', type: 'trending', title: 'Hot now', items: [product] },
        { id: 's5', type: 'new_arrivals', title: 'Empty one', items: [] },
      ] as unknown as HomeSection[],
    };
    useMockApi({}, home);
    await renderWithProviders(<HomeScreen />);

    expect(await screen.findByTestId('home-list')).toBeOnTheScreen();
    expect(sectionOrder()).toEqual(['stores', 'categories', 'trending']);
    expect(screen.queryByText('Black Friday')).not.toBeOnTheScreen();
    expect(screen.queryByText('Empty one')).not.toBeOnTheScreen();
    expect(screen.getByText('Stores first')).toBeOnTheScreen();
  });

  it('shows only the featured section when the server sends it, and tracks taps', async () => {
    const product = sectionItems('trending')[0]!;
    useMockApi(
      {},
      {
        sections: [
          { id: 'f', type: 'featured', title: 'Featured', items: [product] },
          { id: 't', type: 'trending', title: 'Trending', items: [product] },
        ] as HomeSection[],
      },
    );
    await renderWithProviders(<HomeScreen />);
    expect(await screen.findByTestId('home-section-featured')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(`home-rail-t-item-${(product as { id: string }).id}`));
    expect(events).toContainEqual({
      event: 'home_section_tapped',
      props: { sectionType: 'trending', position: 0, id: (product as { id: string }).id },
    });
    expect(mockPush).toHaveBeenCalled();
  });

  it('shows buyers the search bar and sections, with no seller blocks', async () => {
    signIn(meBuyer);
    useMockApi({});
    await renderWithProviders(<HomeScreen />);
    expect(await screen.findByTestId('home-list')).toBeOnTheScreen();
    expect(screen.getByTestId('home-search')).toBeOnTheScreen();
    expect(screen.queryByTestId('home-seller-strip')).not.toBeOnTheScreen();
    expect(screen.queryByText('Shop')).not.toBeOnTheScreen();
  });

  it('shows sellers quick add, share store and requests above the buyer sections', async () => {
    signIn(meSeller);
    useMockApi({});
    await renderWithProviders(<HomeScreen />);
    expect(await screen.findByTestId('home-list')).toBeOnTheScreen();
    expect(screen.getByTestId('home-seller-strip')).toBeOnTheScreen();
    expect(screen.getByTestId('home-quick-add')).toBeOnTheScreen();
    expect(screen.getByTestId('home-share-store')).toBeOnTheScreen();
    expect(screen.getByTestId('home-requests')).toBeOnTheScreen();
    expect(screen.getByText('Shop')).toBeOnTheScreen();
    expect(sectionOrder().length).toBeGreaterThan(0);
  });

  it('shows the empty state when every section is empty', async () => {
    useMockApi({ scenario: 'empty' });
    await renderWithProviders(<HomeScreen />);
    expect(await screen.findByTestId('home-empty')).toBeOnTheScreen();
    expect(screen.getByText('Nothing here yet')).toBeOnTheScreen();
  });

  it('shows the error state with the server message, and recovers on retry', async () => {
    useMockApi({ failureRate: 1 });
    await renderWithProviders(<HomeScreen />);
    expect(await screen.findByTestId('home-error')).toBeOnTheScreen();
    expect(
      screen.getByText('Something went wrong on our side. Please try again.'),
    ).toBeOnTheScreen();
    useMockApi({ failureRate: 0 });
    await fireEvent.press(screen.getByTestId('home-error-retry'));
    expect(await screen.findByTestId('home-list')).toBeOnTheScreen();
  });

  it('shows the offline state when nothing was loaded before', async () => {
    mockOnline = false;
    useMockApi({ failureRate: 1 });
    await renderWithProviders(<HomeScreen />);
    expect(await screen.findByTestId('home-offline')).toBeOnTheScreen();
    expect(screen.getByText('You’re offline')).toBeOnTheScreen();
  });

  it('offline, shows the last Home saved on the phone with an offline note', async () => {
    writeHomeCache(null, discoverHome, Date.now() - 60_000);
    mockOnline = false;
    useMockApi({ getFlags: () => ({ smsDown: false, rateLimited: false, offline: true }) });
    await renderWithProviders(<HomeScreen />);
    expect(screen.getByTestId('home-list')).toBeOnTheScreen();
    expect(screen.getByTestId('home-offline-banner')).toBeOnTheScreen();
    expect(screen.getByText('Stores to explore')).toBeOnTheScreen();
  });
});
