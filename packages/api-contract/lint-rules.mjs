/**
 * Nexa's own contract rules (the conventions at the top of openapi.yaml), for `pnpm lint:api`.
 * A known exception is listed here with its reason, so a new one can't slip in unnoticed. The ones
 * marked "for the owner" change behaviour: docs/backend/contract-review.md.
 */

/** Short, fixed lists that answer without `nextCursor` today (for the owner: B2). */
const LISTS_WITHOUT_CURSOR = new Set([
  'listLegalDocuments',
  'getRequiredLegal',
  'listMyLegalAcceptances',
  'acceptLegalDocuments',
  'getConsents',
  'updateConsents',
  'adminSearch',
  'adminListProhibitedCategories',
  'adminListKeywords',
  'adminLedgerAccounts',
  'listCampaignAssets',
  'listSocialAccounts',
  'removeSocialAccount',
]);
/** Answers a bare array today (for the owner: B2). */
const BARE_ARRAYS = new Set(['adminListAmbassadorCampuses']);

/**
 * Every operation that moves money, or promises it. Each needs a required Idempotency-Key.
 * `true` = has it. For the owner (B1): `'body'` = its key is a field of the body, `'waiting'` = it
 * has none. The check then only makes sure the list stays honest.
 */
const MOVES_MONEY = {
  createOrder: true,
  payOrder: true,
  createRefundRequest: true,
  respondToDispute: true,
  subscribeToTier: true,
  changeSubscriptionTier: true,
  paySubscription: true,
  createPhysicalOrder: true,
  createServiceOrder: true,
  confirmReceived: true,
  approveServiceOrder: true,
  cancelLateServiceOrder: true,
  refundTicketOrder: true,
  cancelEvent: true,
  requestEarlyPayout: true,
  adminActOnEvent: true,
  adminDecideEarlyPayout: true,
  adminSetEventReserve: true,
  declinePhysicalSale: true,
  declineServiceOrder: true,
  fundCampaign: true,
  reserveTickets: true,
  checkoutTickets: true,
  transferTicket: true,
  acceptTicketTransfer: true,
  cancelTicketTransfer: true,
  claimReward: true,
  putPayoutAccount: true,
  adminDecideReferralReview: true,
  adminPayoutAction: 'waiting',
  adminProposeAdjustment: 'body',
  adminDecideAdjustment: 'waiting',
  adminDecideDispute: 'waiting',
  adminActOnPhysicalOrder: 'waiting',
  adminActOnServiceOrder: 'waiting',
  adminApproveAmbassadorMonth: 'waiting',
  adminProposeAirdrop: 'body',
  adminDecideAirdrop: 'waiting',
  adminProposeCampaign: 'body',
  adminActOnCampaign: 'waiting',
  adminActOnCampaignPost: 'waiting',
  approveSubmission: 'waiting',
  endCampaign: 'waiting',
};

const list = (v) => (v === undefined ? [] : [v].flat());

/** Every property a schema gives its object, through `allOf` and `$ref`. */
function propertiesOf(schema, ctx, from) {
  const { node, location } = ctx.resolve(schema, from);
  const own = Object.entries(node?.properties ?? {}).map(([name, s]) => [
    name,
    ctx.resolve(s, location?.absolutePointer).node ?? s,
  ]);
  return Object.fromEntries([
    ...(node?.allOf ?? []).flatMap((s) => Object.entries(propertiesOf(s, ctx))),
    ...own,
  ]);
}
/** Runs `check(operation, path, method, ctx)` on every operation. */
const eachOperation = (check) => () => ({
  PathItem: {
    Operation(operation, ctx, parents) {
      check(operation, String(parents.pathKey ?? ctx.rawLocation.pointer.split('/')[2]), ctx);
    },
  },
});
const pathOf = (raw) => raw.replace(/~1/g, '/').replace(/~0/g, '~');
const isPublic = (operation) =>
  operation.security?.length === 0 || operation.security?.some((s) => Object.keys(s).length === 0);

const rules = {
  /** Panel endpoints live under /admin/v1 and take the panel's sign-in; the app's never do. */
  'admin-sign-in': eachOperation((op, raw, ctx) => {
    const admin = pathOf(raw).startsWith('/admin/v1/');
    if (!admin && !pathOf(raw).startsWith('/v1/'))
      ctx.report({ message: 'A path starts with /v1/ or /admin/v1/.' });
    const panel = op.security?.length === 1 && 'adminBearer' in op.security[0];
    const signingIn = pathOf(raw).startsWith('/admin/v1/auth/') && op.security?.length === 0;
    if (admin && !panel && !signingIn)
      ctx.report({ message: '/admin/v1 endpoints need `security: [adminBearer]`.' });
    if (!admin && op.security?.some((s) => 'adminBearer' in s))
      ctx.report({ message: 'Only /admin/v1 endpoints take the panel’s sign-in.' });
  }),

  /** Every error is `{ code, message }`. */
  'error-shape': eachOperation((op, _raw, ctx) => {
    for (const [status, answer] of Object.entries(op.responses ?? {})) {
      if (/^[123]/.test(status)) continue;
      const { node } = ctx.resolve(answer);
      const schema = node?.content?.['application/json']?.schema;
      const props = schema ? propertiesOf(schema, ctx) : {};
      if (!props.code || !props.message)
        ctx.report({ message: `${status} must answer the Error schema.` });
    }
  }),

  /** An endpoint that needs a sign-in says what happens without one. */
  'not-signed-in': eachOperation((op, raw, ctx) => {
    if (isPublic(op) || pathOf(raw) === '/admin/v1/auth/sign-out') return;
    if (!op.responses?.['401']) ctx.report({ message: 'Needs a 401 answer.' });
  }),

  /** A list is `{ data, nextCursor }`, never a bare array. */
  'list-page': eachOperation((op, _raw, ctx) => {
    for (const [status, answer] of Object.entries(op.responses ?? {})) {
      if (!status.startsWith('2')) continue;
      const { node } = ctx.resolve(answer);
      const schema = node?.content?.['application/json']?.schema;
      if (!schema) continue;
      const { node: shape } = ctx.resolve(schema);
      if (list(shape?.type).includes('array')) {
        if (!BARE_ARRAYS.has(op.operationId))
          ctx.report({ message: 'Answer { data, nextCursor }, not a bare array.' });
        continue;
      }
      const props = propertiesOf(schema, ctx);
      const isList = props.data && list(props.data.type).includes('array');
      if (isList && !props.nextCursor && !LISTS_WITHOUT_CURSOR.has(op.operationId))
        ctx.report({ message: 'A list needs `nextCursor` beside `data`.' });
    }
  }),

  /** Money is a whole number of kobo, or a Money object. */
  'money-in-kobo': () => ({
    Schema(schema, ctx) {
      for (const [name, raw] of Object.entries(schema.properties ?? {})) {
        const { node } = ctx.resolve(raw);
        const at = ctx.location.child(['properties', name]);
        if (/kobo$/i.test(name) && !list(node?.type).includes('integer'))
          ctx.report({ message: `${name} must be an integer number of kobo.`, location: at });
        const plain = list(node?.type).some((t) => t === 'number' || t === 'integer');
        if (plain && /(price|amount|fee|balance|budget|cost|commission|payout)$/i.test(name))
          ctx.report({ message: `${name} looks like money: use Money.`, location: at });
        if (/(naira|ngn)$/i.test(name))
          ctx.report({ message: `${name}: amounts are in kobo.`, location: at });
      }
    },
  }),

  /** camelCase names, kebab-case paths, and times that say they are times. */
  names: () => ({
    PathItem(_item, ctx) {
      for (const part of String(ctx.key).split('/').filter(Boolean))
        if (!/^(\{[a-z][A-Za-z0-9]*\}|[a-z0-9]+(-[a-z0-9]+)*)$/.test(part))
          ctx.report({ message: `"${part}" should be kebab-case, or a {camelCase} name.` });
    },
    Operation(op, ctx) {
      if (!/^[a-z][A-Za-z0-9]*$/.test(op.operationId ?? ''))
        ctx.report({ message: 'operationId is camelCase.' });
    },
    Schema(schema, ctx) {
      for (const [name, raw] of Object.entries(schema.properties ?? {})) {
        const at = ctx.location.child(['properties', name]);
        // Under `can` and `byStatus` the names are action or status words, as sent elsewhere.
        if (!/^[a-z][A-Za-z0-9]*$/.test(name) && !/\/(can|byStatus)$/.test(ctx.location.pointer))
          ctx.report({ message: `"${name}" should be camelCase.`, location: at });
        const { node } = ctx.resolve(raw);
        if (/At$/.test(name) && list(node?.type).includes('string') && node.format !== 'date-time')
          ctx.report({ message: `${name} should be format: date-time (UTC).`, location: at });
      }
    },
  }),

  /** Anything that moves money needs an Idempotency-Key, so a repeat has no second effect. */
  'moves-money': () => {
    const left = new Set(Object.keys(MOVES_MONEY));
    return {
      Operation(op, ctx) {
        const state = MOVES_MONEY[op.operationId];
        if (!state) return;
        left.delete(op.operationId);
        const has = (op.parameters ?? []).some((p) => {
          const { node } = ctx.resolve(p);
          return node?.name === 'Idempotency-Key' && node.required;
        });
        if (state === true && !has)
          ctx.report({ message: 'Moves money: needs a required Idempotency-Key.' });
        if (state !== true && has)
          ctx.report({ message: 'Has its key now: mark it `true` in lint-rules.mjs.' });
      },
      Root: {
        leave(_root, ctx) {
          if (left.size)
            ctx.report({
              message: `lint-rules.mjs names unknown operations: ${[...left].join(', ')}`,
            });
        },
      },
    };
  },
};

export default function nexaRules() {
  return { id: 'nexa', rules: { oas3: rules } };
}
