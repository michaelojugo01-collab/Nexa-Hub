import { Redirect } from 'expo-router';

import { flagRoute } from '@/features/flags/FlagRoute';

/** The old address of the referral list: now a tab of Rankings. */
function TopReferrers() {
  return <Redirect href="/leaderboards?tab=referrers" />;
}

export default flagRoute('affiliateLeaderboard', TopReferrers);
