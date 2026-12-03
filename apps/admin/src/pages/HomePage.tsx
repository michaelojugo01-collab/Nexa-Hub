import { Link } from 'react-router';

import { PageHeader } from '@/components/states';
import { Card } from '@/components/ui/card';
import { ROLE_LABEL } from '@/lib/format';
import { visibleSections } from '@/lib/sections';
import { useMe } from '@/lib/use-me';

const BLURB: Record<string, string> = {
  users: 'Find a user or seller, restrict or suspend, reveal contact details with a reason.',
  flags: 'Which release modules are on in the app.',
  kill_switches: 'Switch checkout, payouts, sign-ups, publishing or uploads off in an emergency.',
  audit_log: 'Every admin action: who, what, before and after, and why.',
};

/** Part A Home: the sections this role can open. Platform metrics come in Part C. */
export function HomePage() {
  const me = useMe().data!;
  const sections = visibleSections(me.sections).filter((s) => s.key !== 'home');
  return (
    <>
      <PageHeader
        title={`Hello, ${me.name.split(' ')[0]}`}
        description={`You’re signed in as ${ROLE_LABEL[me.role].toLowerCase()}. Every change you make needs a reason and is logged.`}
      />
      <div className="grid grid-cols-2 gap-4" data-testid="home-sections">
        {sections.map((s) => (
          <Link key={s.key} to={s.path} data-testid={`home-${s.key}`}>
            <Card className="flex h-full flex-col gap-2 hover:bg-surface-muted">
              <div className="flex items-center gap-2">
                <s.icon aria-hidden className="h-4 w-4 text-text" />
                <span className="font-medium text-text">{s.label}</span>
              </div>
              <p className="text-sm text-text-muted">{BLURB[s.key]}</p>
            </Card>
          </Link>
        ))}
      </div>
    </>
  );
}
