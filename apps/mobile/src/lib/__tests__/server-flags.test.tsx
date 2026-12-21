import { FLAG_CATALOGUE } from '@nexa/mocks';

import { defaultFlags, readFlag, useFlagOverrides, useServerFlags } from '@/lib/flags';

describe('feature flags from the server (F12)', () => {
  afterEach(() => {
    useServerFlags.setState({ values: {} });
    useFlagOverrides.setState({ overrides: {} });
  });

  it('the admin panel controls exactly the app’s flags', () => {
    expect(FLAG_CATALOGUE.map((f) => f.key).sort()).toEqual(Object.keys(defaultFlags).sort());
  });

  it('server values win over defaults; Dev overrides win over both; unknown keys ignored', () => {
    expect(readFlag('services')).toBe(false);
    useServerFlags.getState().setValues({ services: true, somethingNew: true });
    expect(readFlag('services')).toBe(true);
    expect(useServerFlags.getState().values).toEqual({ services: true });
    useFlagOverrides.getState().setOverride('services', false);
    expect(readFlag('services')).toBe(false);
  });
});
