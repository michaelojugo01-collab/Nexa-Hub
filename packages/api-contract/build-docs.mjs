// Builds the contract's pages into dist/, with everything they need: Redocly's own page loads its
// script from their website, this one uses the copy that comes with the installed tool.
//   pnpm docs:api            build
//   pnpm docs:api --serve    build, then show them on http://127.0.0.1:4600
//   … --json                 also the contract as one JSON file, for apps/api
import { execFileSync } from 'node:child_process';
import { copyFileSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const page = join(here, 'dist/api-docs.html');
const script = join(here, 'dist/redoc.standalone.js');

const redocly = (command, out) =>
  execFileSync(
    'redocly',
    [command, 'nexa@v1', '--config', 'lint.redocly.yaml', '-o', out],
    { cwd: here, stdio: 'inherit', env: { ...process.env, REDOCLY_TELEMETRY: 'off' } },
  );
redocly('build-docs', 'dist/api-docs.html');
if (process.argv.includes('--json')) redocly('bundle', 'dist/openapi.json');

const cli = dirname(
  realpathSync(createRequire(import.meta.url).resolve('@redocly/cli/package.json')),
);
copyFileSync(join(cli, 'lib/chunks/redoc.standalone.js'), script);

const remote = /https:\/\/cdn\.redocly\.com\/redoc\/[^"]+\/redoc\.standalone\.js/g;
const html = readFileSync(page, 'utf8');
const local = html.replace(remote, '/redoc.standalone.js');
if (local === html || local.includes('cdn.redocly.com'))
  throw new Error('The page changed shape: check how it loads its script.');
writeFileSync(page, local);

if (process.argv.includes('--serve')) {
  const port = 4600;
  createServer((req, res) => {
    const isScript = req.url === '/redoc.standalone.js';
    res.setHeader('content-type', `text/${isScript ? 'javascript' : 'html'}; charset=utf-8`);
    res.end(readFileSync(isScript ? script : page)); // the page has its own addresses, like /checkout
  }).listen(port, '127.0.0.1', () => console.log(`API docs: http://127.0.0.1:${port}`));
}
