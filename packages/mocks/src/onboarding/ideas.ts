import type { ProductIdea } from '@nexa/api-contract';

/**
 * Product ideas for new sellers (PROPOSED, GET /v1/onboarding/product-ideas). Server data: the
 * app never ships its own list. Written for Nigeria; each names a product type and category so
 * "Use this idea" presets the editor. Placeholder copy until the owner writes the final list.
 */
export const productIdeas: ProductIdea[] = [
  {
    id: 'idea_past_questions',
    title: 'Past-question packs',
    body: 'WAEC, JAMB, NECO or your department’s past questions with worked answers, as a PDF.',
    typeCode: 'A10',
    categorySlug: 'education',
  },
  {
    id: 'idea_course_notes',
    title: 'Your course notes',
    body: 'Clean, original notes for a course you aced. Students pay for good summaries.',
    typeCode: 'A10',
    categorySlug: 'education',
  },
  {
    id: 'idea_recipe_ebook',
    title: 'Recipe ebook',
    body: 'Party jollof, small chops, soups for the week: your best recipes with photos.',
    typeCode: 'A1',
    categorySlug: 'food',
  },
  {
    id: 'idea_cooking_class',
    title: 'Short cooking class',
    body: 'A few short videos showing one dish from market to plate.',
    typeCode: 'A6',
    categorySlug: 'food',
  },
  {
    id: 'idea_beat_pack',
    title: 'Beat pack',
    body: 'Afrobeats, amapiano or highlife instrumentals with clear terms for use.',
    typeCode: 'A4',
    categorySlug: 'music',
  },
  {
    id: 'idea_sample_pack',
    title: 'Sound and sample pack',
    body: 'Drums, log drums and vocal chops producers can use in their own songs.',
    typeCode: 'A4',
    categorySlug: 'music',
  },
  {
    id: 'idea_cv_templates',
    title: 'CV and cover letter templates',
    body: 'Templates that work for Nigerian graduate trainee and NYSC applications.',
    typeCode: 'A2',
    categorySlug: 'business',
  },
  {
    id: 'idea_business_plan',
    title: 'Business plan template',
    body: 'A fill-in plan for a small business, with a simple budget sheet.',
    typeCode: 'A7',
    categorySlug: 'business',
  },
  {
    id: 'idea_presets',
    title: 'Lightroom presets',
    body: 'Presets tuned for brown skin and Lagos light. Show before-and-after photos.',
    typeCode: 'A5',
    categorySlug: 'photography',
  },
  {
    id: 'idea_flyer_templates',
    title: 'Flyer and social media templates',
    body: 'Editable Canva or Photoshop designs for church events, birthdays and sales.',
    typeCode: 'A3',
    categorySlug: 'design',
  },
  {
    id: 'idea_coding_course',
    title: 'Short video course',
    body: 'Teach one skill in under an hour: Excel, a first website, editing on your phone.',
    typeCode: 'A6',
    categorySlug: 'tech',
  },
  {
    id: 'idea_prompt_pack',
    title: 'Prompt pack',
    body: 'Prompts that save time for students, small shops or content creators.',
    typeCode: 'A9',
    categorySlug: 'tech',
  },
  {
    id: 'idea_skincare_guide',
    title: 'Skincare routine guide',
    body: 'Routines for our weather and products you can buy here, by skin type.',
    typeCode: 'A1',
    categorySlug: 'beauty',
  },
  {
    id: 'idea_workout_plan',
    title: 'Home workout plan',
    body: 'A 4-week plan with no equipment, as a PDF or short videos.',
    typeCode: 'A11',
    categorySlug: 'fitness',
  },
  {
    id: 'idea_sewing_patterns',
    title: 'Sewing patterns',
    body: 'Printable patterns for ankara styles, with sizes and simple steps.',
    typeCode: 'A11',
    categorySlug: 'fashion',
  },
  {
    id: 'idea_colouring_book',
    title: 'Printable art or colouring book',
    body: 'Your illustrations as wall prints or a colouring book for children.',
    typeCode: 'A11',
    categorySlug: 'art',
  },
];

/** Where sharing works best (server text, shown with Share after publishing). */
export const shareTips = [
  'Post it on your WhatsApp status: it’s where most first buyers come from.',
  'Send it to one or two groups where people already ask about this.',
  'Put your store link in your Instagram or TikTok bio.',
];
