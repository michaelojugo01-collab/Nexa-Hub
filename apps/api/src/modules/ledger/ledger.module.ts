import { Module } from '@nestjs/common';

import { moduleHealth } from '../module-health.js';

/**
 * Postings, earnings, holds, payouts, corrections, reconciliation. MONEY review rules. The only module that moves money.
 * Empty until step 4 (F7), after decision D-01 and the design review: docs/backend/architecture.md.
 */
@Module({ controllers: [moduleHealth('ledger')] })
export class LedgerModule {}
