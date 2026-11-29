import { SYNONYM_GROUPS } from './synonyms';

/**
 * Text helpers for the mock search (F10): normalising, simple stemming, synonym expansion and
 * typo correction. A stand-in for Postgres full-text search + pg_trgm; not a real engine.
 */

const COMBINING_MARKS = /[̀-ͯ]/g;
const STOPWORDS = new Set(['a', 'an', 'and', 'the', 'of', 'for', 'in', 'to', 'with', 'on', 'by']);

/** "Aso-Ebi Lace (2026)" → "aso ebi lace 2026". */
export function normalize(text: string) {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(COMBINING_MARKS, '')
    .replace(/['’‘`]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Plural → singular, roughly ("recipes" → "recipe", "classes" → "class"). */
export function stem(token: string) {
  if (token.length > 4 && token.endsWith('ies')) return `${token.slice(0, -3)}y`;
  if (token.length > 4 && /(ss|sh|ch|x)es$/.test(token)) return token.slice(0, -2);
  if (token.length > 3 && token.endsWith('s') && !token.endsWith('ss')) return token.slice(0, -1);
  return token;
}

export function tokens(text: string) {
  return normalize(text).split(' ').filter(Boolean).map(stem);
}

/** Space-padded stemmed text, so phrases match on word boundaries: " aso ebi lace ". */
export function searchable(text: string) {
  return ` ${tokens(text).join(' ')} `;
}

/** A query term: any of `alternatives` (stemmed phrases) must appear in a document. */
export type Term = { alternatives: string[]; text: string; synonym: boolean };

const groups = SYNONYM_GROUPS.map((g) => g.map((phrase) => tokens(phrase).join(' ')));
const longestPhrase = Math.max(...groups.flat().map((p) => p.split(' ').length));

/** Every word that appears in the synonyms table (never "corrected"). */
export const synonymWords = new Set(groups.flat().flatMap((p) => p.split(' ')));

/**
 * Splits a query into terms. Synonym phrases are found first, longest first, so "aso ebi"
 * becomes one term that also matches "asoebi"; other words are their own term. Stopwords drop.
 */
export function parseQuery(query: string): Term[] {
  const words = tokens(query);
  const terms: Term[] = [];
  let i = 0;
  while (i < words.length) {
    let matched: Term | null = null;
    for (let len = Math.min(longestPhrase, words.length - i); len >= 1 && !matched; len--) {
      const phrase = words.slice(i, i + len).join(' ');
      const group = groups.find((g) => g.includes(phrase));
      if (group) {
        matched = { alternatives: [...new Set(group)], text: phrase, synonym: true };
        i += len;
      }
    }
    if (!matched) {
      const word = words[i]!;
      i += 1;
      if (STOPWORDS.has(word)) continue;
      matched = { alternatives: [word], text: word, synonym: false };
    }
    terms.push(matched);
  }
  return terms;
}

/**
 * Whether `doc` (from `searchable`) contains the term. Whole phrases for synonyms; a word
 * matches at the start of a document word ("recip" finds "recipe"), so typing works.
 */
export function matches(doc: string, term: Term) {
  return term.alternatives.some((alt) =>
    term.synonym || alt.length < 3 ? doc.includes(` ${alt} `) : doc.includes(` ${alt}`),
  );
}

export function levenshtein(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const v = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + cost);
      row.push(v);
      if (v < best) best = v;
    }
    if (best > max) return max + 1;
    prev = row;
  }
  return prev[b.length]!;
}

/** Typo budget: none under 4 letters, 1 for 4–7, 2 for 8 and longer (like pg_trgm-ish). */
export function typoBudget(word: string) {
  return word.length < 4 ? 0 : word.length < 8 ? 1 : 2;
}

/**
 * The closest known word to `word`, or null. `vocabulary` maps words to how often they occur
 * (the most common wins a tie). Words that already start a known word are left alone.
 */
export function correctWord(word: string, vocabulary: Map<string, number>): string | null {
  const budget = typoBudget(word);
  if (budget === 0 || synonymWords.has(word)) return null;
  let best: string | null = null;
  let bestDistance = budget + 1;
  let bestCount = 0;
  for (const [candidate, count] of vocabulary) {
    if (candidate === word) return null;
    if (candidate.startsWith(word)) return null;
    const d = levenshtein(word, candidate, budget);
    if (d < bestDistance || (d === bestDistance && count > bestCount)) {
      best = candidate;
      bestDistance = d;
      bestCount = count;
    }
  }
  return bestDistance <= budget ? best : null;
}
