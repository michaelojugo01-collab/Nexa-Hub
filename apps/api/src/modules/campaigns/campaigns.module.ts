import { Module } from '@nestjs/common';

import { moduleHealth } from '../module-health.js';

/**
 * Campaigns, posts, linked accounts, view checks, brands. MONEY review rules.
 * Empty until step 5 (money), step 7 (R14): docs/backend/architecture.md.
 */
@Module({ controllers: [moduleHealth('campaigns')] })
export class CampaignsModule {}
