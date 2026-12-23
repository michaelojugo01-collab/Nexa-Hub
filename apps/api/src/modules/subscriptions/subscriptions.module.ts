import { Module } from '@nestjs/common';

import { moduleHealth } from '../module-health.js';

/**
 * Tiers, renewals, posts, broadcasts. MONEY review rules.
 * Empty until step 5 (R3): docs/backend/architecture.md.
 */
@Module({ controllers: [moduleHealth('subscriptions')] })
export class SubscriptionsModule {}
