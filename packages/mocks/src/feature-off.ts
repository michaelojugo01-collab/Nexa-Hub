import type { MockResult } from './auth/server';

/**
 * The one answer for a module whose release flag is off (audit C-02): 404 FEATURE_OFF, so an app
 * that still has an old link or old flags can always tell it from "not found". Not for a kill
 * switch (503 …_DISABLED: paused for now) or a seller's own choice (409 TIPS_DISABLED).
 */
export const featureOff = (message = 'This isn’t available yet.'): MockResult<never> => ({
  status: 404,
  body: { code: 'FEATURE_OFF', message },
});
