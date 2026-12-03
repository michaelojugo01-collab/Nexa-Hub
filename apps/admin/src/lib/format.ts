const dateTime = new Intl.DateTimeFormat('en-NG', {
  timeZone: 'Africa/Lagos',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const date = new Intl.DateTimeFormat('en-NG', {
  timeZone: 'Africa/Lagos',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/** Lagos time, as everywhere in Nexa. */
export function formatDateTime(iso: string | null | undefined) {
  return iso ? dateTime.format(new Date(iso)) : '—';
}

export function formatDate(iso: string | null | undefined) {
  return iso ? date.format(new Date(iso)) : '—';
}

export const ROLE_LABEL = {
  support: 'Support',
  finance: 'Finance',
  moderator: 'Moderator',
  super_admin: 'Super-admin',
} as const;
