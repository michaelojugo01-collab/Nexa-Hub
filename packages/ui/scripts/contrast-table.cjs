// Writes docs/design/contrast.md from the tokens: node packages/ui/scripts/contrast-table.cjs
/* global __filename, __dirname */
const { writeFileSync } = require('fs');
const { join } = require('path');
const jiti = require('jiti')(__filename);
const { contrastTable } = jiti('../src/contrast.ts');

const rows = (theme) =>
  contrastTable(theme)
    .map(
      (r) =>
        `| ${r.fg} \`${r.fgColor}\` | ${r.bg} \`${r.bgColor}\` | ${r.use} | ${r.min}:1 | ${r.ratio.toFixed(2)}:1 | ${r.pass ? '✅' : '❌'} |`,
    )
    .join('\n');

const head =
  '| Foreground | Background | Used for | Needs | Ratio | |\n| --- | --- | --- | --- | --- | --- |';
const md = `# Contrast table

Generated from \`packages/ui\` by \`node packages/ui/scripts/contrast-table.cjs\`; checked on
every test run by \`apps/mobile/src/app-tests/contrast.test.ts\`. WCAG 2: 4.5:1 for text, 3:1
for large text and non-text UI (indicators, icons, input outlines). \`border\` is a decorative
hairline (no requirement): anything that must be seen uses \`borderStrong\`.

## Dark (designed first)

${head}
${rows('dark')}

## Light

${head}
${rows('light')}
`;
writeFileSync(join(__dirname, '../../../docs/design/contrast.md'), md);
console.log('docs/design/contrast.md written');
