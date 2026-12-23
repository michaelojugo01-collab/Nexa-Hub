import { Module } from '@nestjs/common';

import { moduleHealth } from '../module-health.js';

/**
 * Sign-in, sessions, profile, identity checks, legal, consents, deletion. Sign-in follows the money review rules.
 * Empty until step 2 (F1, F13): docs/backend/architecture.md.
 */
@Module({ controllers: [moduleHealth('identity')] })
export class IdentityModule {}
