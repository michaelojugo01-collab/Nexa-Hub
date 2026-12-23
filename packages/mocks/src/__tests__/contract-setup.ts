import { appendFileSync } from 'node:fs';
import { afterEach, vi } from 'vitest';

import { checkAnswer, operationFor } from './contract-check';

const problems = new Set<string>();
/** `CONTRACT_REPORT=file pnpm test` writes every problem and every operation used, and fails nothing. */
const report = process.env.CONTRACT_REPORT;

vi.mock('../mock-fetch', async (original) => {
  const real = await original<typeof import('../mock-fetch')>();
  return {
    ...real,
    createMockFetch: (...args: Parameters<typeof real.createMockFetch>) => {
      const send = real.createMockFetch(...args);
      return async (url: string, init: RequestInit = {}) => {
        const res = await send(url, init as never);
        const method = init.method ?? 'GET';
        const operation = operationFor(method, String(url));
        // An address the contract doesn't have gets the mock's own 404.
        if (!operation) {
          if (res.status !== 404) problems.add(`${method} ${url}: not in the contract`);
          return res;
        }
        if (report) appendFileSync(report, `USED ${operation.operationId}\n`);
        const text = await res.clone().text();
        const body: unknown = text ? JSON.parse(text) : null;
        for (const p of checkAnswer(operation, res.status, body))
          // Sent on purpose: Home must skip a section type it doesn't know.
          if (!p.includes('"campaign_banner"')) problems.add(`${operation.operationId} ${p}`);
        return res;
      };
    },
  };
});

afterEach(() => {
  const found = [...problems];
  problems.clear();
  if (!found.length) return;
  if (report) appendFileSync(report, found.map((p) => `${p}\n`).join(''));
  else throw new Error(`Answers that don’t match openapi.yaml:\n${found.join('\n')}`);
});
