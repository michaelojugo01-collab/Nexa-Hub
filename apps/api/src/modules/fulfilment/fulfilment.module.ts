import { Module } from '@nestjs/common';

import { moduleHealth } from '../module-health.js';

/**
 * Cart, addresses, delivery prices, couriers, returns. MONEY review rules.
 * Empty until step 6 (R5): docs/backend/architecture.md.
 */
@Module({ controllers: [moduleHealth('fulfilment')] })
export class FulfilmentModule {}
