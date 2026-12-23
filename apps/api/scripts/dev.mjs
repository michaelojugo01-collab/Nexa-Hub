/** `pnpm api:dev`: builds on every change and restarts the API and the worker. Ctrl+C stops all. */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

if (!existsSync('.env')) {
  console.error('No apps/api/.env yet. Run `pnpm api:setup` first.');
  process.exit(1);
}
const once = (command, args) => {
  const { status } = spawnSync(command, args, { stdio: 'inherit' });
  if (status !== 0) process.exit(status ?? 1);
};
once('node', ['scripts/generate.mjs', '--if-missing']);
once('tsc', ['-p', 'tsconfig.build.json']);

const run = (command, args) => spawn(command, args, { stdio: 'inherit' });
const programs = [
  run('tsc', ['-p', 'tsconfig.build.json', '--watch', '--preserveWatchOutput']),
  run('node', ['--env-file=.env', '--watch', 'dist/main.js']),
  run('node', ['--env-file=.env', '--watch', 'dist/worker.js']),
];
const stop = () => programs.forEach((p) => p.kill());
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
