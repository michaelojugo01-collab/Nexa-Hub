/** `pnpm api:setup`: once, on a new machine: your own settings file. An existing one is kept. */
import { constants, copyFileSync } from 'node:fs';

try {
  copyFileSync('.env.example', '.env', constants.COPYFILE_EXCL);
  console.log('Made apps/api/.env.');
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  console.log('apps/api/.env is already there: left as it is.');
}
