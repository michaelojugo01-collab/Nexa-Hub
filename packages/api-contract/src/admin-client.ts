import type { components, operations } from './generated/schema';
import { createRequester, type FetchLike } from './client';

type S = components['schemas'];

export type AdminRole = S['AdminRole'];
export type AdminSection = S['AdminSection'];
export type AdminPermission = S['AdminPermission'];
export type AdminActor = S['AdminActor'];
export type AdminSignInRequest = S['AdminSignInRequest'];
export type AdminTwoStepChallenge = S['AdminTwoStepChallenge'];
export type AdminTwoStepRequest = S['AdminTwoStepRequest'];
export type AdminSession = S['AdminSession'];
export type AdminMe = S['AdminMe'];
export type AdminSearchResult = S['AdminSearchResult'];
export type AdminSearchResults = S['AdminSearchResults'];
export type MaskedField = S['MaskedField'];
export type AdminUserStatus = S['AdminUserStatus'];
export type AdminStoreRef = S['AdminStoreRef'];
export type AdminUserSummary = S['AdminUserSummary'];
export type AdminStatusChange = S['AdminStatusChange'];
export type AdminUserDetail = S['AdminUserDetail'];
export type AdminUserPage = S['AdminUserPage'];
export type AdminActionRequest = S['AdminActionRequest'];
export type AdminRevealRequest = S['AdminRevealRequest'];
export type AdminRevealedValue = S['AdminRevealedValue'];
export type AdminFlag = S['AdminFlag'];
export type AdminFlagPage = S['AdminFlagPage'];
export type AdminFlagUpdate = S['AdminFlagUpdate'];
export type KillSwitchKey = S['KillSwitchKey'];
export type KillSwitch = S['KillSwitch'];
export type KillSwitchPage = S['KillSwitchPage'];
export type KillSwitchUpdate = S['KillSwitchUpdate'];
export type AuditTargetType = S['AuditTargetType'];
export type AuditEntry = S['AuditEntry'];
export type AuditPage = S['AuditPage'];
export type AdminExportRequest = S['AdminExportRequest'];
export type AdminExport = S['AdminExport'];
export type AdminUsersQuery = NonNullable<operations['adminListUsers']['parameters']['query']>;
export type AuditLogQuery = NonNullable<operations['adminListAuditLog']['parameters']['query']>;
export type AdminUserAction = 'restrict' | 'suspend' | 'reinstate';

export type AdminClientOptions = {
  /** e.g. http://localhost:4010 (mock server) — no trailing slash */
  baseUrl: string;
  fetch?: FetchLike;
  /** The admin session token (memory/sessionStorage in the panel; a cookie in production). */
  getToken: () => string | null;
  /** Called once when the server answers 401 (SESSION_EXPIRED / TWO_STEP_REQUIRED). */
  onSessionEnded: () => void;
  timeoutMs?: number;
};

const enc = encodeURIComponent;

/** Typed client for `/admin/v1` (F12). The server checks the role on every call. */
export function createAdminClient(options: AdminClientOptions) {
  const request = createRequester({
    baseUrl: options.baseUrl,
    fetch: options.fetch,
    timeoutMs: options.timeoutMs,
    auth: {
      getAccessToken: options.getToken,
      // Admin sessions are never refreshed: a 401 always means sign in again.
      refresh: async () => null,
      onSessionEnded: options.onSessionEnded,
    },
  });

  return {
    signIn: (body: AdminSignInRequest) =>
      request<AdminTwoStepChallenge>('POST', '/admin/v1/auth/sign-in', { body, skipAuth: true }),
    twoStep: (body: AdminTwoStepRequest) =>
      request<AdminSession>('POST', '/admin/v1/auth/two-step', { body, skipAuth: true }),
    signOut: (token: string) =>
      request<void>('POST', '/admin/v1/auth/sign-out', {
        skipAuth: true,
        headers: { Authorization: `Bearer ${token}` },
      }),
    getMe: () => request<AdminMe>('GET', '/admin/v1/me'),
    search: (q: string, call: { signal?: AbortSignal } = {}) =>
      request<AdminSearchResults>('GET', '/admin/v1/search', { query: { q }, ...call }),

    listUsers: (query: AdminUsersQuery = {}, call: { signal?: AbortSignal } = {}) =>
      request<AdminUserPage>('GET', '/admin/v1/users', { query, ...call }),
    getUser: (id: string) => request<AdminUserDetail>('GET', `/admin/v1/users/${enc(id)}`),
    userAction: (id: string, action: AdminUserAction, body: AdminActionRequest) =>
      request<AdminUserDetail>('POST', `/admin/v1/users/${enc(id)}/${action}`, { body }),
    revealUserField: (id: string, body: AdminRevealRequest) =>
      request<AdminRevealedValue>('POST', `/admin/v1/users/${enc(id)}/reveal`, { body }),

    listFlags: () => request<AdminFlagPage>('GET', '/admin/v1/flags'),
    updateFlag: (key: string, body: AdminFlagUpdate) =>
      request<AdminFlag>('PATCH', `/admin/v1/flags/${enc(key)}`, { body }),

    listKillSwitches: () => request<KillSwitchPage>('GET', '/admin/v1/kill-switches'),
    setKillSwitch: (key: KillSwitchKey, body: KillSwitchUpdate) =>
      request<KillSwitch>('PUT', `/admin/v1/kill-switches/${enc(key)}`, { body }),

    listAuditLog: (query: AuditLogQuery = {}, call: { signal?: AbortSignal } = {}) =>
      request<AuditPage>('GET', '/admin/v1/audit-log', { query, ...call }),

    createExport: (body: AdminExportRequest) =>
      request<AdminExport>('POST', '/admin/v1/exports', { body }),
  };
}

export type AdminClient = ReturnType<typeof createAdminClient>;
