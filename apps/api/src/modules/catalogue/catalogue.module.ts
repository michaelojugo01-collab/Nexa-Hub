import { Module } from '@nestjs/common';

import { moduleHealth } from '../module-health.js';

/**
 * Products, uploads, categories, bundles, variants, stock.
 * Empty until step 3 (F4), steps 5 and 6 (R1, R4): docs/backend/architecture.md.
 */
@Module({ controllers: [moduleHealth('catalogue')] })
export class CatalogueModule {}
