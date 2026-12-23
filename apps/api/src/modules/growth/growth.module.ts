import { Module } from '@nestjs/common';

import { moduleHealth } from '../module-health.js';

/**
 * Referrals, ambassadors, levels, challenges, rewards, airdrops. MONEY review rules.
 * Empty until step 5 (R8), step 7 (R12): docs/backend/architecture.md.
 */
@Module({ controllers: [moduleHealth('growth')] })
export class GrowthModule {}
