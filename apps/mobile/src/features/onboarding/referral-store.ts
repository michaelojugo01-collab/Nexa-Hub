import { create } from 'zustand';

/** Same shape the server accepts; anything else is ignored (the server checks the code itself). */
const CODE = /^[A-Za-z0-9]{4,20}$/;

type PendingReferral = { code: string | null; setCode: (code: string | null) => void };

/**
 * A referral or invite code from a link that opened the app (?ref=CODE). Memory only: it is
 * sent with the intent answer after sign-up, even while the referrals flag is off (D3).
 */
export const usePendingReferral = create<PendingReferral>((set) => ({
  code: null,
  setCode: (code) => set({ code }),
}));

/** Keeps the ?ref= code of an incoming app path, if it has a valid one. */
export function rememberReferral(path: string) {
  const query = path.split('?').slice(1).join('?');
  if (!query) return;
  const ref = new URLSearchParams(query).get('ref');
  if (ref && CODE.test(ref)) usePendingReferral.getState().setCode(ref.toUpperCase());
}
