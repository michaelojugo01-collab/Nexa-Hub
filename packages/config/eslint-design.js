// Design rules as lint (UI/UX polish, 2026-12). Used by the app; the web pages and the admin
// panel join when their font pass is done. See CLAUDE.md "Design rules".
const WEIGHT_CLASS = String.raw`(^|\s|:)font-(thin|extralight|light|normal|medium|semibold|bold|extrabold|black)(\s|$)`;

const designRules = {
  'no-restricted-syntax': [
    'error',
    {
      selector: "Property[key.name='fontWeight']",
      message:
        'No font weights: Nexa Bogle has one weight, and on Android a missing weight can switch to the system font. Build hierarchy with size, capitals, spacing and colour.',
    },
    {
      selector: `Literal[value=/${WEIGHT_CLASS}/]`,
      message:
        'No font weight classes (font-semibold, font-bold …): see packages/ui/fonts/README.md.',
    },
    {
      selector: `TemplateElement[value.raw=/${WEIGHT_CLASS}/]`,
      message:
        'No font weight classes (font-semibold, font-bold …): see packages/ui/fonts/README.md.',
    },
    {
      selector: 'Literal[value=/BlackOpsOne/]',
      message:
        'Black Ops One is the single accent: use <AccentText place="…"> in an approved place.',
    },
  ],
};

module.exports = { designRules };
