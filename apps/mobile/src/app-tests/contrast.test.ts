import { contrastTable, onChromeGradientRatio } from '@nexa/ui';

// Every text/background pair in both themes reaches 4.5:1 (3:1 for non-text UI such as
// chrome indicators and input outlines). Table: docs/design/contrast.md.
describe.each(['dark', 'light'] as const)('%s theme contrast', (theme) => {
  it.each(contrastTable(theme).map((r) => [`${r.fg} on ${r.bg}`, r] as const))(
    '%s',
    (_name, row) => {
      expect(row.ratio).toBeGreaterThanOrEqual(row.min);
    },
  );
});

it.each(['dark', 'light'] as const)('text on the chrome gradient is readable (%s)', (theme) => {
  expect(onChromeGradientRatio(theme)).toBeGreaterThanOrEqual(4.5);
});
