import { create } from 'zustand';

import { onSignOut } from '@/lib/auth/sign-out';
import { jsonFile } from '@/lib/json-file';

export type Rect = { x: number; y: number; width: number; height: number };

type Visit = { id: number; screen: string; startedAt: number; shown: boolean };

type GuidanceState = {
  /** The screen visit now in front (one tip per visit). */
  visit: Visit | null;
  /** Tips whose trigger the current screen says is met, with words to fill in ({date}). */
  triggered: Record<string, { visitId: number; vars?: Record<string, string> }>;
  /** The floating tip on screen now. */
  active: { tipId: string; visitId: number } | null;
  /** This session's budget. */
  sessionShown: number;
  lastShownAt: number | null;
  /** Things that hold every tip back (sheets, uploads…), by owner id. */
  blockers: Record<string, true>;
  /** Measured elements, in window coordinates, by target name. */
  targets: Record<string, Rect>;
  /** Tips dismissed on this phone (shown at once, before the server answers). */
  localDismissed: Record<string, true>;
  /** Visits per screen and stores opened, kept on the phone ("second visit" triggers). */
  counts: Record<string, number>;
  seenStores: string[];
  /** The one "New" card of the day: which one, and the day it was first shown (O-01). */
  announcement: { id: string; day: string } | null;
  /** Dev settings and tests: tips off entirely. */
  disabled: boolean;

  startVisit: (screen: string, now: number) => number;
  endVisit: (visitId: number) => void;
  trigger: (tipId: string, visitId: number, on: boolean, vars?: Record<string, string>) => void;
  show: (tipId: string, visitId: number, now: number, counts: boolean) => void;
  clearActive: () => void;
  dismissLocal: (key: string) => void;
  restoreLocal: (keys: string[]) => void;
  block: (owner: string, on: boolean) => void;
  setTarget: (name: string, rect: Rect | null) => void;
  claimAnnouncement: (id: string, day: string) => void;
  setDisabled: (disabled: boolean) => void;
  resetSession: () => void;
  /** Counts a visit to a screen (or a store page) and returns the new count. */
  countVisit: (key: string) => number;
  noteStore: (slug: string) => number;
  /** Dev settings: forget everything on this phone. */
  resetLocal: () => void;
};

type Saved = {
  dismissed: string[];
  counts: Record<string, number>;
  seenStores: string[];
  announcement?: GuidanceState['announcement'];
};
const file = jsonFile<Saved>('nexa-guidance.json');
const saved = () => file.read() ?? { dismissed: [], counts: {}, seenStores: [] };
function save(s: Pick<GuidanceState, 'localDismissed' | 'counts' | 'seenStores' | 'announcement'>) {
  file.write({
    dismissed: Object.keys(s.localDismissed),
    counts: s.counts,
    seenStores: s.seenStores.slice(-20),
    announcement: s.announcement,
  });
}

let seq = 0;

export const useGuidance = create<GuidanceState>((set) => ({
  visit: null,
  triggered: {},
  active: null,
  sessionShown: 0,
  lastShownAt: null,
  blockers: {},
  targets: {},
  localDismissed: Object.fromEntries(saved().dismissed.map((k) => [k, true as const])),
  counts: saved().counts,
  seenStores: saved().seenStores,
  announcement: saved().announcement ?? null,
  disabled: false,

  startVisit: (screen, now) => {
    const id = ++seq;
    set({ visit: { id, screen, startedAt: now, shown: false }, triggered: {}, active: null });
    return id;
  },
  endVisit: (visitId) =>
    set((s) => (s.visit?.id === visitId ? { visit: null, triggered: {}, active: null } : {})),
  trigger: (tipId, visitId, on, vars) =>
    set((s) => {
      if (s.visit?.id !== visitId) return {};
      const triggered = { ...s.triggered };
      if (on) triggered[tipId] = { visitId, vars };
      else delete triggered[tipId];
      return { triggered };
    }),
  show: (tipId, visitId, now, counts) =>
    set((s) => ({
      active: { tipId, visitId },
      visit: s.visit && s.visit.id === visitId ? { ...s.visit, shown: true } : s.visit,
      sessionShown: counts ? s.sessionShown + 1 : s.sessionShown,
      lastShownAt: counts ? now : s.lastShownAt,
    })),
  clearActive: () => set({ active: null }),
  dismissLocal: (key) =>
    set((s) => {
      const next = { ...s, localDismissed: { ...s.localDismissed, [key]: true as const } };
      save(next);
      return { localDismissed: next.localDismissed };
    }),
  restoreLocal: (keys) =>
    set((s) => {
      const localDismissed = { ...s.localDismissed };
      for (const k of keys) delete localDismissed[k];
      save({ ...s, localDismissed });
      return { localDismissed };
    }),
  block: (owner, on) =>
    set((s) => {
      if (!!s.blockers[owner] === on) return {};
      const blockers = { ...s.blockers };
      if (on) blockers[owner] = true;
      else delete blockers[owner];
      return { blockers };
    }),
  setTarget: (name, rect) =>
    set((s) => {
      const targets = { ...s.targets };
      if (rect) targets[name] = rect;
      else delete targets[name];
      return { targets };
    }),
  claimAnnouncement: (id, day) =>
    set((s) => {
      if (s.announcement?.day === day) return {};
      const announcement = { id, day };
      save({ ...s, announcement });
      return { announcement };
    }),
  setDisabled: (disabled) => set({ disabled, active: null }),
  resetSession: () => set({ sessionShown: 0, lastShownAt: null, active: null }),
  countVisit: (key) => {
    let n = 0;
    set((s) => {
      n = (s.counts[key] ?? 0) + 1;
      const counts = { ...s.counts, [key]: n };
      save({ ...s, counts });
      return { counts };
    });
    return n;
  },
  noteStore: (slug) => {
    let n = 0;
    set((s) => {
      const seenStores = s.seenStores.includes(slug) ? s.seenStores : [...s.seenStores, slug];
      n = seenStores.length;
      save({ ...s, seenStores });
      return { seenStores };
    });
    return n;
  },
  resetLocal: () => {
    file.remove();
    set({
      localDismissed: {},
      counts: {},
      seenStores: [],
      announcement: null,
      sessionShown: 0,
      lastShownAt: null,
    });
  },
}));

onSignOut(() => useGuidance.getState().resetLocal());

/** A sheet, upload or anything else that must never have a tip over it. */
export function blockGuidance(owner: string, on: boolean) {
  useGuidance.getState().block(owner, on);
}
