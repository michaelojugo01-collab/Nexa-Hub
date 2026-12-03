import { useQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';

import { Input } from '@/components/ui/input';
import { adminApi } from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { queryKeys } from '@/lib/query-keys';

/** Search across what the admin can open (users and stores in Part A). Server ranked. */
export function GlobalSearch() {
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const t = window.setTimeout(() => setQ(text.trim()), 300);
    return () => window.clearTimeout(t);
  }, [text]);

  const results = useQuery({
    queryKey: queryKeys.search(q),
    queryFn: ({ signal }) => adminApi.search(q, { signal }),
    enabled: q.length >= 2,
  });

  const go = (id: string) => {
    setOpen(false);
    setText('');
    navigate(`/users/${encodeURIComponent(id)}`);
  };

  return (
    <div className="relative w-search">
      <Search
        aria-hidden
        className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-text-subtle"
      />
      <Input
        type="search"
        aria-label="Search users and stores"
        placeholder="Search name, @username, store, phone (last 4)"
        className="pl-10"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
          if (e.key === 'Enter' && results.data?.data[0]) go(results.data.data[0].id);
        }}
        data-testid="global-search"
      />
      {open && q.length >= 2 ? (
        <div
          role="listbox"
          className="absolute left-0 right-0 top-12 z-40 rounded-md border border-border bg-surface p-1 shadow-md"
          data-testid="global-search-results">
          {results.isLoading ? (
            <p className="px-2 py-1.5 text-sm text-text-muted">Searching…</p>
          ) : results.error ? (
            <p className="px-2 py-1.5 text-sm text-error">{errorMessage(results.error)}</p>
          ) : !results.data?.data.length ? (
            <p className="px-2 py-1.5 text-sm text-text-muted">No matches.</p>
          ) : (
            results.data.data.map((r) => (
              <button
                key={`${r.kind}-${r.id}`}
                type="button"
                role="option"
                aria-selected={false}
                className="flex w-full flex-col items-start rounded-sm px-2 py-1.5 text-left hover:bg-surface-muted"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => go(r.id)}
                data-testid={`global-search-${r.kind}-${r.id}`}>
                <span className="text-sm font-medium text-text">{r.label}</span>
                <span className="text-xs text-text-muted">{r.detail}</span>
              </button>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}
