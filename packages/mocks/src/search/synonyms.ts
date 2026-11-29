/**
 * Nigerian spellings, slang and related terms for the mock search (F10; the spec asks for a
 * synonyms table). Each group is a set of words or phrases that should find each other:
 * searching any one of them matches products that contain any other. The real backend keeps
 * the same table in Postgres (or Meilisearch/Typesense synonyms). PROPOSED list: edit freely.
 */
export const SYNONYM_GROUPS: readonly (readonly string[])[] = [
  ['aso ebi', 'asoebi', 'aso-ebi'],
  ['waec', 'wassce', 'neco', 'jamb', 'utme', 'post utme', 'past questions'],
  ['naija', 'nigeria', 'nigerian', '9ja'],
  ['ileya', 'sallah', 'eid', 'eid al adha', 'eid el kabir'],
  ['pikin', 'pickin', 'children', 'child', 'kids', 'kid'],
  ['okrika', 'thrift', 'bend down select', 'second hand', 'preloved'],
  ['owambe', 'party', 'parties'],
  ['ankara', 'wax print', 'african print'],
  ['adire', 'tie dye', 'tie and dye'],
  ['agbada', 'babariga', 'grand boubou'],
  ['gele', 'headtie', 'head tie'],
  ['jollof', 'jollof rice'],
  ['suya', 'beef skewers'],
  ['cv', 'resume', 'curriculum vitae'],
  ['nysc', 'corper', 'corpers', 'corps member', 'youth service'],
  ['skincare', 'skin care'],
  ['braids', 'braiding', 'cornrows', 'plaits', 'shuku'],
  ['afrobeats', 'afrobeat', 'afro beats', 'afropop'],
  ['beat', 'instrumental', 'riddim'],
  ['small chops', 'finger food', 'snacks'],
  ['puff puff', 'puffpuff', 'bofrot'],
  ['akara', 'bean cakes', 'kosai'],
  ['lagos', 'eko'],
  ['abuja', 'fct'],
  ['port harcourt', 'portharcourt', 'ph', 'pitakwa'],
  ['side hustle', 'hustle', 'business idea', 'biz'],
  ['pos', 'point of sale'],
  ['spreadsheet', 'excel', 'sheet'],
  ['lesson note', 'lesson plan', 'scheme of work'],
  ['trad', 'traditional wedding', 'traditional marriage', 'introduction ceremony'],
  ['ebook', 'e-book', 'e book'],
  ['wig', 'wigs', 'frontal', 'unit'],
];
