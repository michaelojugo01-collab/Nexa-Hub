import { create } from 'zustand';

import { jsonFile } from '@/lib/json-file';

/** Light or dark, chosen in Profile → Appearance. 'system' follows the phone's setting. */
export type ThemePreference = 'system' | 'dark' | 'light';

type DisplayPrefs = { theme?: ThemePreference };

const file = jsonFile<DisplayPrefs>('display-prefs.json');

function readSaved(): ThemePreference {
  const saved = file.read()?.theme;
  return saved === 'dark' || saved === 'light' || saved === 'system' ? saved : 'system';
}

type ThemePreferenceState = {
  preference: ThemePreference;
  setPreference: (preference: ThemePreference) => void;
};

/** Read synchronously at start, so the first frame already has the right theme. */
export const useThemePreference = create<ThemePreferenceState>((set) => ({
  preference: readSaved(),
  setPreference: (preference) => {
    file.write({ ...file.read(), theme: preference });
    set({ preference });
  },
}));
