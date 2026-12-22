import { EARNER_LEVELS, type EarnerLevel, type EarnerLevelKey } from '@nexa/api-contract';

export type LevelDef = (typeof EARNER_LEVELS)[number];

export const levelDef = (key: EarnerLevelKey): LevelDef =>
  EARNER_LEVELS.find((l) => l.key === key)!;
export const publicLevel = (key: EarnerLevelKey): EarnerLevel => {
  const { name, rank } = levelDef(key);
  return { key, name, rank };
};
export const rankOf = (key: EarnerLevelKey | null) => (key ? levelDef(key).rank : 0);

/** Bronze is the first completed sale, whatever its size; the rest are volume lines. */
const passes = (l: LevelDef, volumeKobo: number) =>
  l.thresholdKobo === null ? volumeKobo > 0 : volumeKobo >= l.thresholdKobo;

/** Every level a volume has passed, lowest first. */
export const levelsFor = (volumeKobo: number) => EARNER_LEVELS.filter((l) => passes(l, volumeKobo));
export const levelFor = (volumeKobo: number): EarnerLevelKey | null =>
  levelsFor(volumeKobo).at(-1)?.key ?? null;
