import { Module } from '@nestjs/common';

import { moduleHealth } from '../module-health.js';

/**
 * Events, daily totals, seller figures, tracking links.
 * Empty until step 7 (F11, R6): docs/backend/architecture.md.
 */
@Module({ controllers: [moduleHealth('analytics')] })
export class AnalyticsModule {}
