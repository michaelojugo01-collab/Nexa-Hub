import { isApiError } from '@nexa/api-contract';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { logger } from './logger';

/**
 * Crash reports, ready for a service such as Sentry (addition 4): `sendCrashesTo()` is the only line to
 * add. Until then nothing leaves the phone. A report says where and what broke, never who or with what:
 * no user, no typed text, no numbers, no addresses, no server messages. docs/crash-reporting.md.
 */
export type CrashReport = {
  /** app: the whole app stopped; screen: one screen, and the person could go on. */
  kind: 'app' | 'screen';
  name: string;
  message: string;
  /** Function and file lines only. */
  stack: string[];
  /** The route's pattern, like "product/[store]/[product]": never the values. */
  route: string | null;
  platform: string;
  version: string | null;
  at: string;
};

const MAX_MESSAGE = 200;
const MAX_FRAMES = 30;
/** A crash that repeats while drawing must not send hundreds. */
const MAX_PER_RUN = 20;

/** Takes out anything that could be about a person. Better too much than too little. */
export function scrub(text: string): string {
  return (
    text
      .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, '[link]')
      .replace(/[^\s@"'<>]+@[^\s@"'<>]+/g, '[email]')
      // One quoted word is a property's name; anything longer can be what somebody typed.
      .replace(/["'“‘`]([^"'”’`]*)(["'”’`]|$)/g, (all, inside: string) =>
        /^[A-Za-z_$][\w$]{0,40}$/.test(inside) && !/\d{3}/.test(inside) ? all : '[text]',
      )
      // Our IDs (usr_…, ord_…) and tokens.
      .replace(/\S*\b[a-z]{2,5}_\w+\S*/g, '[id]')
      .replace(/\+?\d[\d\s().,-]{3,}\d/g, '[number]')
      .replace(/\S*\d{5,}\S*/g, '[id]')
      .slice(0, MAX_MESSAGE)
  );
}

let route: string | null = null;
let sent = 0;
let send: ((report: CrashReport) => void) | null = null;
/** Crashes from before the service was ready (it starts after the first screen). */
let waiting: CrashReport[] = [];

export function setCrashRoute(segments: readonly string[]) {
  route = segments.join('/') || 'home';
}

export function describeCrash(error: unknown, kind: CrashReport['kind']): CrashReport {
  const e = error instanceof Error ? error : null;
  return {
    kind,
    name: e?.name ?? 'NotAnError',
    // The server's words can name people and amounts; its code can't.
    message: isApiError(error) ? `${error.status} ${error.code}` : e ? scrub(e.message) : '',
    stack: (e?.stack ?? '')
      .split('\n')
      .map((line) => line.trim())
      // The first lines repeat the message. Hermes writes "at name (file)", Safari "name@file".
      .filter((line) => /^at |^[\w$.<>/[\]]*@\S+:\d+$/.test(line))
      .slice(0, MAX_FRAMES)
      .map((line) =>
        line.replace(/[a-z]+:\/\/[^\s)]*\/([^/\s)]+)/gi, '$1').replace(/\?[^:)\s]*/g, ''),
      ),
    route,
    platform: Platform.OS,
    version: Constants.expoConfig?.version ?? null,
    at: new Date().toISOString(),
  };
}

export function reportCrash(error: unknown, kind: CrashReport['kind']) {
  // Reporting must never be what crashes the app.
  try {
    if (sent >= MAX_PER_RUN) return;
    sent += 1;
    const report = describeCrash(error, kind);
    if (send) send(report);
    else waiting.push(report);
  } catch (problem) {
    logger.warn('Could not report a crash', problem);
  }
}

/** Connects the service, and hands it what already happened. */
export function sendCrashesTo(service: (report: CrashReport) => void) {
  send = service;
  const earlier = waiting;
  waiting = [];
  earlier.forEach((report) => {
    try {
      service(report);
    } catch (problem) {
      logger.warn('Could not report a crash', problem);
    }
  });
}

type ErrorUtilsLike = {
  getGlobalHandler: () => (error: unknown, isFatal?: boolean) => void;
  setGlobalHandler: (handler: (error: unknown, isFatal?: boolean) => void) => void;
};

/** Errors outside drawing (a tap, a timer) that stop the app. Call once, before the first screen. */
export function watchForCrashes(
  utils = (globalThis as { ErrorUtils?: ErrorUtilsLike }).ErrorUtils,
) {
  if (!utils) return; // the web build
  const before = utils.getGlobalHandler();
  utils.setGlobalHandler((error, isFatal) => {
    if (isFatal) reportCrash(error, 'app');
    before(error, isFatal);
  });
}

/** Tests only. */
export function resetCrashReports() {
  [route, sent, send, waiting] = [null, 0, null, []];
}
