import { NotAvailableScreen } from '@/features/flags/NotAvailableScreen';

/** A link to an R7 screen while `studentMarketplace` is off: the page every closed part shows. */
export function CampusUnavailable() {
  return <NotAvailableScreen testID="campus-unavailable" />;
}
