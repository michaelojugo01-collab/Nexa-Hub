import { Module } from '@nestjs/common';

import { moduleHealth } from '../module-health.js';

/**
 * Search, Home, feed, collections, rankings, featured.
 * Empty until step 7 (F10, R10): docs/backend/architecture.md.
 */
@Module({ controllers: [moduleHealth('discovery')] })
export class DiscoveryModule {}
