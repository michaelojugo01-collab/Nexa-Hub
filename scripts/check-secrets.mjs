/**
 * Fails if a file git tracks looks like it holds a secret, or is a file that always does (keys,
 * .env). Run by CI and by hand: `pnpm check:secrets`. It prints where, never the secret itself.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const RULES = [
  ['payment provider secret key', /\bsk_(live|test)_[A-Za-z0-9]{12,}/],
  ['Flutterwave secret key', /\bFLWSECK(_TEST)?-[A-Za-z0-9]{12,}/],
  ['private key', /-----BEGIN (RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/],
  ['AWS key', /\b(AKIA|ASIA)[0-9A-Z]{16}\b/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['GitHub token', /\b(gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})/],
  ['Slack token', /\bxox[abeoprs]-[A-Za-z0-9-]{10,}/],
  ['Anthropic or OpenAI key', /\bsk-(ant-|proj-)?[A-Za-z0-9_-]{32,}/],
  ['npm token', /\bnpm_[A-Za-z0-9]{36}\b/],
  [
    'password inside a web address',
    /\b(postgres(ql)?|mysql|mongodb(\+srv)?|redis|https?):\/\/[^\s:/@'"`<>{}$]+:[^\s:/@'"`<>{}$]{4,}@/,
  ],
];
/** `.env` itself is tracked on purpose here: public settings only, its lines are checked like any other. */
const NEVER_TRACKED =
  /(^|\/)\.env\.(?!example$)[^/]+$|\.(p8|p12|pfx|jks|keystore|mobileprovision)$/;
const BINARY = /\.(png|jpe?g|webp|gif|ico|ttf|otf|woff2?|pdf|mp[34]|wav)$/i;

/** What is wrong with one file: `[line, kind]` pairs (line 0 = the file itself). */
export function findSecrets(path, text) {
  const found = NEVER_TRACKED.test(path) ? [[0, 'a file that must never be committed']] : [];
  text.split('\n').forEach((line, i) => {
    for (const [kind, re] of RULES) if (re.test(line)) found.push([i + 1, kind]);
  });
  return found;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8', maxBuffer: 1e8 })
    .split('\0')
    .filter(Boolean);
  const problems = files.flatMap((path) => {
    const readable = !BINARY.test(path) && statSync(path, { throwIfNoEntry: false })?.isFile();
    const text = readable ? readFileSync(path, 'utf8') : '';
    return findSecrets(path, text).map(([line, kind]) => `${path}:${line}  ${kind}`);
  });
  if (problems.length) {
    console.error(
      `Possible secrets (change the key too: git keeps old versions):\n${problems.join('\n')}`,
    );
    process.exitCode = 1;
  } else console.log(`No secrets in ${files.length} files.`);
}
