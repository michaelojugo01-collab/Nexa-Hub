import { notFound } from 'next/navigation';
import type { Metadata } from 'next';

import { AppActions } from '@/components/AppActions';
import { PageShell } from '@/components/PageShell';
import { transferMetadata } from '@/lib/seo';

/**
 * R15: the link in "someone sent you a ticket". It asks the server nothing and says nothing about
 * the ticket: who sent what is only for the person it was sent to, signed in, in the app.
 */

type Props = { params: Promise<{ id: string }> };

export async function generateStaticParams() {
  return [];
}

async function idOf(params: Props['params']) {
  const { id } = await params;
  if (!/^[\w-]{3,64}$/.test(id)) notFound();
  return id;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return transferMetadata(await idOf(params));
}

export default async function TicketTransferPage({ params }: Props) {
  const path = `/ticket-transfers/${await idOf(params)}`;
  return (
    <PageShell path={path} type="ticket_transfer">
      <section className="flex flex-col gap-4 px-5 pt-10" data-testid="transfer-page">
        <h1 className="font-display text-title uppercase text-text">Someone sent you a ticket</h1>
        <p className="text-base text-text">
          Open it in the Nexa Hub app. Sign in with the phone number it was sent to, then accept it.
        </p>
        <AppActions path={path} primaryLabel="Open in the app" />
      </section>
    </PageShell>
  );
}
