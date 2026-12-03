'use client';

/** Server or network problem (not a missing page). */
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto flex w-full max-w-page flex-col gap-4 px-5 pt-16">
      <h1 className="font-display text-title uppercase text-text">Something went wrong</h1>
      <p className="text-base text-text-muted">Please check your connection and try again.</p>
      <button
        type="button"
        onClick={reset}
        className="rounded-full bg-primary px-5 py-3 font-display text-label uppercase text-text-inverse">
        Try again
      </button>
    </main>
  );
}
