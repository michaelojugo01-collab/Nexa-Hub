import { useSubscriptionAlerts } from '@/features/memberships/use-memberships';
import { useOnboarding } from '@/features/onboarding/use-onboarding';

/**
 * What wants this person first when several things do (audit, section 6): a payment problem, then
 * the setup checklist. Everything lower (welcome card, announcements) waits. Both answers are the
 * server's.
 */
export function useAttention(): 'payment' | 'checklist' | null {
  const alerts = useSubscriptionAlerts().data?.data ?? [];
  const checklist = useOnboarding().data?.checklist?.show;
  if (alerts.some((a) => a.action === 'pay_now')) return 'payment';
  return checklist ? 'checklist' : null;
}
