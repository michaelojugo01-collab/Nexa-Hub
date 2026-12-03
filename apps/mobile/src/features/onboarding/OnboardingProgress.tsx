import { StepProgress } from '@/components';

export function OnboardingProgress({ step, total }: { step: number; total: number }) {
  return <StepProgress step={step} total={total} className="pt-2" labelTestID="onboarding-step" />;
}
