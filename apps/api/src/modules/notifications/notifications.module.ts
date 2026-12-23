import { Module } from '@nestjs/common';

import { moduleHealth } from '../module-health.js';

/**
 * Events, inbox, push, email, SMS, WhatsApp.
 * Empty until parts in steps 2 and 4, the rest in step 7 (F9): docs/backend/architecture.md.
 */
@Module({ controllers: [moduleHealth('notifications')] })
export class NotificationsModule {}
