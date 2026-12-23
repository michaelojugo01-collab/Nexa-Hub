import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { envSchema, readEnv } from '../src/config/env.js';

import { TEST_ENV } from './app.js';

const example = Object.fromEntries(
  readFileSync(new URL('../.env.example', import.meta.url), 'utf8')
    .split('\n')
    .filter((line) => /^[A-Z]/.test(line))
    .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]),
);

describe('settings', () => {
  it('.env.example has every name, and works as it is', () => {
    expect(Object.keys(example).sort()).toEqual(Object.keys(envSchema.shape).sort());
    expect(readEnv(example)).toMatchObject({
      APP_ENV: 'local',
      CORS_ORIGINS: ['http://localhost:5174', 'http://localhost:8081'],
    });
  });

  it('says which are wrong, never their values', () => {
    const wrong = { ...TEST_ENV, DATABASE_URL: 'mysql://secret', S3_BUCKET: undefined };
    expect(() => readEnv(wrong)).toThrow(/DATABASE_URL[\s\S]*S3_BUCKET/);
    expect(() => readEnv(wrong)).not.toThrow(/secret/);
  });

  it('refuses production while there are stubs', () => {
    expect(() => readEnv({ ...TEST_ENV, APP_ENV: 'production' })).toThrow(
      /Not ready for production/,
    );
  });
});
