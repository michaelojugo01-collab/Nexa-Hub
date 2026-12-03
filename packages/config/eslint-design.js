// Design rules as lint (UI/UX polish, 2026-12). Used by the app; the web pages and the admin
// panel join when their font pass is done. See CLAUDE.md "Design rules".
const WEIGHT_CLASS = String.raw`(^|\s|:)font-(thin|extralight|light|normal|medium|semibold|bold|extrabold|black)(\s|$)`;

// className fragments like text-[10px], w-[73px], bg-[#fff], top-[3px]
const ARBITRARY_CLASS = String.raw`(^|\s|:)-?[a-z][a-z0-9-]*-\[[^\]]+\]`;
// Style keys that take a size: width/height, padding/margin, gap, radius, font size, offsets.
const SIZE_KEYS = String.raw`^(width|height|minWidth|minHeight|maxWidth|maxHeight|padding|paddingTop|paddingBottom|paddingLeft|paddingRight|paddingHorizontal|paddingVertical|margin|marginTop|marginBottom|marginLeft|marginRight|marginHorizontal|marginVertical|gap|rowGap|columnGap|borderRadius|fontSize|lineHeight|letterSpacing|top|bottom|left|right)$`;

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
    // Raw values: colours, sizes and spacing come from tokens (classes, useTheme(), or the
    // spacing / radius / layout / typeScale objects from @nexa/ui), never typed in by hand.
    {
      selector: String.raw`Literal[value=/^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/]`,
      message:
        'No raw colours: use a token class (bg-surface, text-text-muted) or useTheme().colors.',
    },
    {
      selector: String.raw`Literal[value=/^(rgba?|hsla?)\(/]`,
      message:
        'No raw colours: use a token class (bg-surface, text-text-muted) or useTheme().colors.',
    },
    {
      selector: `Literal[value=/${ARBITRARY_CLASS}/]`,
      message:
        'No arbitrary Tailwind values (text-[10px], w-[73px] …): use the token classes from @nexa/ui.',
    },
    {
      selector: `TemplateElement[value.raw=/${ARBITRARY_CLASS}/]`,
      message:
        'No arbitrary Tailwind values (text-[10px], w-[73px] …): use the token classes from @nexa/ui.',
    },
    {
      selector: `Property[key.name=/${SIZE_KEYS}/] > Literal.value[value>1]`,
      message:
        'No raw sizes in styles: use a class (p-4, h-12, rounded-lg, text-body) or spacing / radius / layout / typeScale from @nexa/ui.',
    },
    {
      selector: 'Literal[value=/BlackOpsOne/]',
      message:
        'Black Ops One is the single accent: use <AccentText place="…"> in an approved place.',
    },
  ],
};

module.exports = { designRules };
