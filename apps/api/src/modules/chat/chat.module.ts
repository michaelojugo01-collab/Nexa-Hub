import { Module } from '@nestjs/common';

import { moduleHealth } from '../module-health.js';

/**
 * Conversations, requests, warnings, blocks.
 * Empty until step 7: docs/backend/architecture.md.
 */
@Module({ controllers: [moduleHealth('chat')] })
export class ChatModule {}
