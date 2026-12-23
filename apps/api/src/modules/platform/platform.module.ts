import { Module } from '@nestjs/common';

import { moduleHealth } from '../module-health.js';

/**
 * Admin sign-in and roles, audit log, flags, kill switches, app status, lists.
 * Empty until steps 1 and 2, step 7 (F12): docs/backend/architecture.md.
 */
@Module({ controllers: [moduleHealth('platform')] })
export class PlatformModule {}
