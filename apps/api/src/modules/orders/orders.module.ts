import { Module } from '@nestjs/common';

import { moduleHealth } from '../module-health.js';

/**
 * Orders, payments, provider messages, tips. MONEY review rules.
 * Empty until step 4 (F6), step 5 (R1): docs/backend/architecture.md.
 */
@Module({ controllers: [moduleHealth('orders')] })
export class OrdersModule {}
