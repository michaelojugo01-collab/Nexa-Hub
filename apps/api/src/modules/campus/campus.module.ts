import { Module } from '@nestjs/common';

import { moduleHealth } from '../module-health.js';

/**
 * Schools, student checks, pickup points.
 * Empty until step 7 (R7): docs/backend/architecture.md.
 */
@Module({ controllers: [moduleHealth('campus')] })
export class CampusModule {}
