/**
 * Builds the Android JavaScript bundle the way EAS's `production` profile does and fails if
 * test-only code or a secret is in it (docs/app-security-review.md, 1 and 2).
 *   pnpm --filter @nexa/mobile check:release-bundle [--platform ios]
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const at = process.argv.indexOf('--platform');
const platform = at > 0 ? process.argv[at + 1] : 'android';
const out = mkdtempSync(join(tmpdir(), 'nexa-release-'));

/** Mock people, the mock admin password, test ID numbers, the pretend checkout; then real secrets. */
const FORBIDDEN = [
  /nexa-admin/,
  /22200000007/,
  /Adaeze Okafor/,
  /adaezeprints/,
  /\}\.bridge/,
  /Which real API/, // the mock/real switch
  /2348031234567/,
  /checkout\.mock\./,
  /sk_(live|test)_/,
  /BEGIN (RSA |EC )?PRIVATE KEY/,
  /AKIA[0-9A-Z]{16}/,
  /xox[bp]-/,
];
const files = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((f) =>
    f.isDirectory() ? files(join(dir, f.name)) : [join(dir, f.name)],
  );

try {
  // --no-bytecode keeps the text readable; it is the same code as in the Hermes bundle.
  const built = spawnSync(
    'npx',
    ['expo', 'export', '--platform', platform, '--no-bytecode', '--output-dir', out],
    {
      stdio: ['ignore', 'ignore', 'inherit'],
      env: {
        ...process.env,
        NODE_ENV: 'production',
        EXPO_PUBLIC_USE_MOCKS: 'false',
        EXPO_PUBLIC_DEV_TOOLS: '',
        EXPO_PUBLIC_API_URL: 'https://api.nexahub.ng',
      },
    },
  );
  if (built.status !== 0) throw new Error('The release bundle did not build.');
  const all = files(out);
  const bundles = all.filter((f) => /\.(js|hbc)$/.test(f));
  if (!bundles.length) throw new Error('No bundle was written.');
  const found = bundles.flatMap((f) => {
    const text = readFileSync(f, 'latin1');
    return FORBIDDEN.filter((re) => re.test(text)).map((re) => {
      const i = text.search(re);
      return `${re}: …${text.slice(Math.max(0, i - 60), i + 60).replace(/\s+/g, ' ')}…`;
    });
  });
  const mb = bundles.reduce((n, f) => n + statSync(f).size, 0) / 1e6;
  console.log(`${platform}: ${mb.toFixed(1)} MB of JavaScript, ${all.length} files.`);
  if (found.length) {
    console.error(`Test-only code or a secret is in the release bundle:\n${found.join('\n')}`);
    process.exitCode = 1;
  } else console.log('Nothing test-only and no secret in it.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  rmSync(out, { recursive: true, force: true });
}
