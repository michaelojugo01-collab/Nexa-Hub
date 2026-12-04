import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';

import type { MockBackend } from '../backend';
import type { MockFlags } from '../handlers';

/**
 * Settings shared by everyone using the local mock server (phone and admin panel), changed
 * with PUT /__mock/settings. Same meaning as the app's EXPO_PUBLIC_MOCK_* values.
 */
export type MockHttpSettings = {
  /** Artificial latency per request. */
  delayMs: number;
  /** 0–1: share of requests answered with a 500 INTERNAL_ERROR. */
  failureRate: number;
  /** 0–1: share of requests whose connection is dropped without an answer (offline-like). */
  dropRate: number;
  /** The Dev settings switches of the in-process mock (SMS down, rate limited, …). */
  flags: MockFlags;
};

export const DEFAULT_HTTP_SETTINGS: MockHttpSettings = {
  delayMs: 300,
  failureRate: 0,
  dropRate: 0,
  flags: { smsDown: false, rateLimited: false },
};

const FLAG_KEYS = [
  'smsDown',
  'rateLimited',
  'checkoutDisabled',
  'homeFeatured',
  'homeUnknownSection',
  'analyticsProcessing',
] as const;

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > 1_000_000) {
        reject(new Error('Body too large'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(status === 204 || body === null ? undefined : JSON.stringify(body));
}

function cors(req: IncomingMessage, res: ServerResponse) {
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin ?? '*');
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Authorization,Content-Type,Accept,Idempotency-Key,X-Step-Up-Token',
  );
  res.setHeader('Access-Control-Max-Age', '600');
  // The admin panel must never be indexed; neither should this.
  res.setHeader('X-Robots-Tag', 'noindex, nofollow');
}

function clampRate(value: unknown, fallback: number) {
  return typeof value === 'number' && value >= 0 && value <= 1 ? value : fallback;
}

/**
 * The shared local mock server (F12): the same handlers as the in-process mock, over HTTP, so
 * a phone on the LAN and the admin panel see the same data. Mock only: no auth beyond the
 * mock's own, no TLS. Control endpoints live under /__mock.
 */
export function createMockHttpServer(
  backend: MockBackend,
  initial: Partial<MockHttpSettings> = {},
  random: () => number = Math.random,
): { server: Server; settings: MockHttpSettings } {
  const settings: MockHttpSettings = {
    ...DEFAULT_HTTP_SETTINGS,
    ...initial,
    flags: { ...DEFAULT_HTTP_SETTINGS.flags, ...initial.flags },
  };
  const mockFetch = backend.fetch({
    getDelayMs: () => settings.delayMs,
    getFlags: () => ({ ...settings.flags, offline: false }),
    random,
    failureRate: 0, // applied below, so it can change at runtime
  });

  const server = createServer(async (req, res) => {
    cors(req, res);
    const url = req.url ?? '/';
    const method = req.method ?? 'GET';
    if (method === 'OPTIONS') return send(res, 204, null);

    try {
      if (url.startsWith('/__mock/')) return await control(method, url, req, res);

      if (random() < settings.dropRate) {
        // Like a lost connection: no answer at all.
        req.socket.destroy();
        return;
      }
      if (random() < settings.failureRate) {
        await new Promise((r) => setTimeout(r, settings.delayMs));
        return send(res, 500, {
          code: 'INTERNAL_ERROR',
          message: 'Something went wrong on our side. Please try again.',
        });
      }
      const raw = method === 'GET' || method === 'HEAD' ? '' : await readBody(req);
      const headers: Record<string, string> = {};
      for (const [k, v] of Object.entries(req.headers)) {
        if (typeof v === 'string') headers[k] = v;
      }
      if (raw) {
        try {
          JSON.parse(raw);
        } catch {
          return send(res, 400, { code: 'VALIDATION_ERROR', message: 'The body is not JSON.' });
        }
      }
      const response = await mockFetch(`http://mock${url}`, {
        method,
        headers: {
          ...(headers.authorization ? { Authorization: headers.authorization } : {}),
          ...headers,
        },
        body: raw || undefined,
      });
      res.writeHead(response.status, { 'Content-Type': 'application/json' });
      res.end(response.status === 204 ? undefined : await response.text());
    } catch (error) {
      send(res, 500, {
        code: 'INTERNAL_ERROR',
        message: error instanceof Error ? error.message : 'Mock server error.',
      });
    }
  });

  async function control(method: string, url: string, req: IncomingMessage, res: ServerResponse) {
    const path = url.split('?')[0];
    if (path === '/__mock/health' && method === 'GET') {
      return send(res, 200, { ok: true, settings });
    }
    if (path === '/__mock/reset' && method === 'POST') {
      await backend.reset();
      return send(res, 204, null);
    }
    if (path === '/__mock/settings' && method === 'GET') return send(res, 200, settings);
    if (path === '/__mock/settings' && method === 'PUT') {
      let patch: Record<string, unknown>;
      try {
        patch = JSON.parse((await readBody(req)) || '{}') as Record<string, unknown>;
      } catch {
        return send(res, 400, { code: 'VALIDATION_ERROR', message: 'The body is not JSON.' });
      }
      if (typeof patch.delayMs === 'number' && patch.delayMs >= 0 && patch.delayMs <= 30_000) {
        settings.delayMs = Math.round(patch.delayMs);
      }
      settings.failureRate = clampRate(patch.failureRate, settings.failureRate);
      settings.dropRate = clampRate(patch.dropRate, settings.dropRate);
      const flags = (patch.flags ?? {}) as Record<string, unknown>;
      for (const key of FLAG_KEYS) {
        if (typeof flags[key] === 'boolean') settings.flags[key] = flags[key] as boolean;
      }
      return send(res, 200, settings);
    }
    return send(res, 404, { code: 'NOT_FOUND', message: 'Unknown mock control endpoint.' });
  }

  return { server, settings };
}
