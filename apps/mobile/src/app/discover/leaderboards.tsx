import { Redirect } from 'expo-router';

import { flagRoute } from '@/features/flags/FlagRoute';

/** The old address of Top and trending: now two tabs of Rankings. */
function TopAndTrending() {
  return <Redirect href="/leaderboards?tab=creators" />;
}

export default flagRoute('leaderboards', TopAndTrending);
