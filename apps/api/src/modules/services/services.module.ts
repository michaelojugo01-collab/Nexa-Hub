import { Module } from '@nestjs/common';

import { moduleHealth } from '../module-health.js';

/**
 * Briefs, deliveries, escrow timers, retainers. MONEY review rules.
 * Empty until step 5 (R9): docs/backend/architecture.md.
 */
@Module({ controllers: [moduleHealth('services')] })
export class ServicesModule {}
