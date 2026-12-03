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
    expect(readFlag('servicesTab')).toBe(false);
    useServerFlags.getState().setValues({ servicesTab: true, somethingNew: true });
    expect(readFlag('servicesTab')).toBe(true);
    expect(useServerFlags.getState().values).toEqual({ servicesTab: true });
    useFlagOverrides.getState().setOverride('servicesTab', false);
    expect(readFlag('servicesTab')).toBe(false);
  });
});
