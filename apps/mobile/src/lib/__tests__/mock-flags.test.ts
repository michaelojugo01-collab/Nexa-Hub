import { mockFlagsFrom } from '@/lib/flags';

describe('EXPO_PUBLIC_MOCK_FLAGS', () => {
  it('turns known flags on in mock mode only', () => {
    expect(mockFlagsFrom('forYouFeed, leaderboards,nope,toString', true)).toEqual({
      forYouFeed: true,
      leaderboards: true,
    });
    expect(mockFlagsFrom('forYouFeed', false)).toEqual({});
    expect(mockFlagsFrom(undefined, true)).toEqual({});
  });
});
