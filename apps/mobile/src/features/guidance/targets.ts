import type { ExplainerKey, GuidanceTarget } from '@nexa/api-contract';
import type { Href } from 'expo-router';

/**
 * Where a guidance card's action goes (R1). The server names a target; the app maps it to a
 * screen or an explainer. Unknown targets do nothing (the card still shows its words).
 */
export function guidanceTarget(
  target: GuidanceTarget | null,
): { href: Href } | { explainer: ExplainerKey } | null {
  switch (target) {
    case 'new_product':
      return { href: '/seller/products/new' };
    case 'new_bundle':
      return { href: '/seller/bundles/new' as Href };
    case 'tip_settings':
      return { href: '/seller/tips' as Href };
    case 'store_page':
      return { href: '/store' };
    case 'payout_account':
      return { href: '/seller/bank-account' };
    case 'explainer_pay_what_you_want':
      return { explainer: 'pay_what_you_want' };
    case 'explainer_bundles':
      return { explainer: 'bundles' };
    case 'explainer_tips_and_fees':
      return { explainer: 'tips_and_fees' };
    default:
      return null;
  }
}
