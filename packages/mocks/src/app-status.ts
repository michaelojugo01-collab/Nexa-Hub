import type { AppStatus } from '@nexa/api-contract';

/**
 * GET /v1/app-status (proposed): maintenance, or a version too old to be used. The server compares
 * versions; the app only shows the words. Switched from Dev settings until the backend has it.
 */
export type AppStatusFlags = {
  maintenance?: boolean;
  /** The oldest version that may still be used, e.g. "1.2.0". */
  minimumVersion?: string | null;
};

const parts = (version: string) => version.split('.').map((n) => Number.parseInt(n, 10) || 0);

export function isOlder(version: string, than: string) {
  const [a, b] = [parts(version), parts(than)];
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) < (b[i] ?? 0);
  }
  return false;
}

export function appStatus(flags: AppStatusFlags, platform?: string, version?: string) {
  if (!/^(ios|android|web)$/.test(platform ?? '') || !/^\d+(\.\d+){0,3}$/.test(version ?? '')) {
    return {
      status: 400,
      body: { code: 'VALIDATION_ERROR', message: 'Send the platform and the app version.' },
    };
  }
  let body: AppStatus = { state: 'ok', title: null, message: null, checkAgainSec: 300 };
  if (flags.maintenance) {
    body = {
      state: 'maintenance',
      title: 'We’ll be back soon',
      message: 'We’re making Nexa Hub better. Your money, orders and files are safe.',
      checkAgainSec: 60,
    };
  } else if (flags.minimumVersion && isOlder(version!, flags.minimumVersion)) {
    body = {
      state: 'update_required',
      title: 'Update Nexa Hub',
      message: 'This version is too old to keep your money and orders safe. The new one is free.',
      checkAgainSec: 300,
    };
  }
  return { status: 200, body };
}

/** Everything else during maintenance. The panel keeps working: that is where it is watched. */
export const MAINTENANCE = {
  status: 503,
  body: {
    code: 'MAINTENANCE',
    message: 'Nexa Hub is closed for a short while. Please try again soon.',
  },
};
