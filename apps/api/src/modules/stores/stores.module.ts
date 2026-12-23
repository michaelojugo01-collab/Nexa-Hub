import { Module } from '@nestjs/common';

import { moduleHealth } from '../module-health.js';

/**
 * Stores, links, follows, public pages.
 * Empty until step 2 (F2, F3): docs/backend/architecture.md.
 */
@Module({ controllers: [moduleHealth('stores')] })
export class StoresModule {}
