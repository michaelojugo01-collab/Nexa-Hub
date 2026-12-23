import { useSegments } from 'expo-router';
import { useEffect } from 'react';

import { setCrashRoute } from '@/lib/crash-reports';

/** Tells crash reports which screen is open: its pattern ("store/[slug]"), never the values. */
export function CrashRoute() {
  const segments = useSegments() as string[];
  const pattern = segments.join('/');
  useEffect(() => setCrashRoute(pattern ? pattern.split('/') : []), [pattern]);
  return null;
}
