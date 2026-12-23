import { NotAvailableScreen } from '@/features/flags/NotAvailableScreen';

/** The test-only screens in a release build (audit S-08): their routes lead to the shared page. */
export {
  NotAvailableScreen as ApiModesScreen,
  NotAvailableScreen as ComponentsGallery,
  NotAvailableScreen as DevSettingsScreen,
  NotAvailableScreen as ListBenchmarkScreen,
  NotAvailableScreen as MockCheckoutScreen,
  NotAvailableScreen as NotificationLogScreen,
};
