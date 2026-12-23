import { Module } from '@nestjs/common';

import { moduleHealth } from '../module-health.js';

/**
 * CSV files, drafts, customer lists.
 * Empty until step 3 (R2): docs/backend/architecture.md.
 */
@Module({ controllers: [moduleHealth('imports')] })
export class ImportsModule {}
