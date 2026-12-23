import { z } from 'zod';

/**
 * Every setting the backend reads, checked when it starts: a missing or wrong one stops it with a
 * list of what to fix. `.env.example` has the same names (a test compares them). Secrets are never
 * printed. Provider keys stay optional until the step that connects the provider.
 */
const empty = (value: unknown) => (value === '' ? undefined : value);
const optional = z.preprocess(empty, z.string().optional());
const list = z
  .string()
  .default('')
  .transform((s) =>
    s
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean),
  );

export const envSchema = z.object({
  // The program
  APP_ENV: z.enum(['local', 'staging', 'production']),
  PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error', 'silent']).default('info'),
  /** Who may call the API from a browser: the admin panel's addresses, separated by commas. */
  CORS_ORIGINS: list,

  // What it needs to run
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, 'must be a postgresql:// address'),
  REDIS_URL: z.string().regex(/^rediss?:\/\//, 'must be a redis:// address'),

  // Files: Cloudflare R2, or SeaweedFS on a laptop
  S3_ENDPOINT: z.url(),
  S3_REGION: z.string().default('auto'),
  S3_BUCKET: z.string().min(1),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),

  // Errors. Empty = nothing is sent
  SENTRY_DSN: optional,

  // Step 2, sign-in and identity
  ACCESS_TOKEN_PRIVATE_KEY: optional,
  FIELD_ENCRYPTION_KEY: optional,
  LOOKUP_HMAC_KEY: optional,
  TERMII_API_KEY: optional,
  AFRICASTALKING_API_KEY: optional,
  AFRICASTALKING_USERNAME: optional,
  WHATSAPP_ACCESS_TOKEN: optional,
  WHATSAPP_PHONE_NUMBER_ID: optional,
  WHATSAPP_APP_SECRET: optional,
  EMAIL_API_KEY: optional,
  IDENTITY_API_KEY: optional,
  EXPO_ACCESS_TOKEN: optional,

  // Step 3, content
  VIDEO_API_KEY: optional,
  VIDEO_SIGNING_KEY: optional,
  LISTING_SUGGESTER_API_KEY: optional,

  // Step 4, money
  FLUTTERWAVE_SECRET_KEY: optional,
  FLUTTERWAVE_WEBHOOK_SECRET: optional,
  PAYSTACK_SECRET_KEY: optional,

  // Step 6, couriers
  COURIER_API_KEY: optional,
  COURIER_WEBHOOK_SECRET: optional,

  // Step 7, campaign view counts
  TIKTOK_CLIENT_KEY: optional,
  TIKTOK_CLIENT_SECRET: optional,
  YOUTUBE_API_KEY: optional,
  INSTAGRAM_APP_ID: optional,
  INSTAGRAM_APP_SECRET: optional,
  X_BEARER_TOKEN: optional,
});

export type Env = z.infer<typeof envSchema>;

/** What must not reach real people yet. Remove a line when the real thing replaces the stub. */
export const STUBS = [
  'sign-in (src/http/sign-in.guard.ts)',
  'rate limits (src/http/rate-limit.stub.ts)',
  'repeat protection (src/http/idempotency.stub.ts)',
];

export function readEnv(source: Record<string, string | undefined> = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    // Names and reasons only: a value could be a secret.
    const problems = result.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Settings to fix (see apps/api/.env.example):\n${problems.join('\n')}`);
  }
  if (result.data.APP_ENV === 'production' && STUBS.length > 0)
    throw new Error(`Not ready for production. Still stubs: ${STUBS.join('; ')}.`);
  return result.data;
}
