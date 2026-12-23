import { Module } from '@nestjs/common';

import { moduleHealth } from '../module-health.js';

/**
 * Refunds, disputes, reviews, badges, reports, moderation. MONEY review rules for refunds.
 * Empty until step 4 (F8), step 7 (R11): docs/backend/architecture.md.
 */
@Module({ controllers: [moduleHealth('trust')] })
export class TrustModule {}
