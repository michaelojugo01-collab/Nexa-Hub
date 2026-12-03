/**
 * Elevation. On white, three soft shadow levels. On black shadows barely show, so depth comes
 * from surface steps, a thin border and a faint inner highlight along the top edge.
 * `boxShadow` is React Native's built-in style (0.76+, both platforms) and plain CSS on web.
 */
export type ElevationLevel = {
  /** Theme colour role for the background at this level */
  surface: 'surface' | 'surfaceRaised';
  /** Theme colour role for a 1 px border, if any */
  border?: 'border' | 'borderStrong';
  boxShadow?: string;
};

export const elevation = {
  light: {
    0: { surface: 'surface', border: 'border' },
    1: {
      surface: 'surface',
      boxShadow: '0px 1px 2px rgba(5, 6, 7, 0.06), 0px 1px 3px rgba(5, 6, 7, 0.08)',
    },
    2: {
      surface: 'surfaceRaised',
      boxShadow: '0px 4px 12px rgba(5, 6, 7, 0.08), 0px 1px 3px rgba(5, 6, 7, 0.06)',
    },
    3: {
      surface: 'surfaceRaised',
      boxShadow: '0px 12px 32px rgba(5, 6, 7, 0.14), 0px 2px 6px rgba(5, 6, 7, 0.08)',
    },
  },
  dark: {
    0: { surface: 'surface', border: 'border' },
    1: {
      surface: 'surface',
      border: 'border',
      boxShadow: 'inset 0px 1px 0px rgba(255, 255, 255, 0.04)',
    },
    2: {
      surface: 'surfaceRaised',
      border: 'border',
      boxShadow: 'inset 0px 1px 0px rgba(255, 255, 255, 0.06)',
    },
    3: {
      surface: 'surfaceRaised',
      border: 'border',
      boxShadow: 'inset 0px 1px 0px rgba(255, 255, 255, 0.08), 0px 16px 40px rgba(0, 0, 0, 0.5)',
    },
  },
} as const satisfies Record<'light' | 'dark', Record<0 | 1 | 2 | 3, ElevationLevel>>;
