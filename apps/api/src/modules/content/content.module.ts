import { Module } from '@nestjs/common';

import { moduleHealth } from '../module-health.js';

/**
 * Library, signed links, stamping, downloads, progress.
 * Empty until step 3 (F5): docs/backend/architecture.md.
 */
@Module({ controllers: [moduleHealth('content')] })
export class ContentModule {}
