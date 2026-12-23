import { AnalyticsModule } from './analytics/analytics.module.js';
import { CampaignsModule } from './campaigns/campaigns.module.js';
import { CampusModule } from './campus/campus.module.js';
import { CatalogueModule } from './catalogue/catalogue.module.js';
import { ChatModule } from './chat/chat.module.js';
import { ContentModule } from './content/content.module.js';
import { DiscoveryModule } from './discovery/discovery.module.js';
import { FulfilmentModule } from './fulfilment/fulfilment.module.js';
import { GrowthModule } from './growth/growth.module.js';
import { IdentityModule } from './identity/identity.module.js';
import { ImportsModule } from './imports/imports.module.js';
import { LedgerModule } from './ledger/ledger.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { PlatformModule } from './platform/platform.module.js';
import { ServicesModule } from './services/services.module.js';
import { StoresModule } from './stores/stores.module.js';
import { SubscriptionsModule } from './subscriptions/subscriptions.module.js';
import { TrustModule } from './trust/trust.module.js';

/** One for each domain. Which owns which tables: docs/backend/data-model.md. */
export const domainModules = [
  IdentityModule,
  StoresModule,
  CatalogueModule,
  ContentModule,
  OrdersModule,
  LedgerModule,
  TrustModule,
  SubscriptionsModule,
  ServicesModule,
  FulfilmentModule,
  NotificationsModule,
  ChatModule,
  DiscoveryModule,
  AnalyticsModule,
  GrowthModule,
  CampusModule,
  ImportsModule,
  CampaignsModule,
  PlatformModule,
];
