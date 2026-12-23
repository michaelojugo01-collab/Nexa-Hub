-- What Prisma can’t say (docs/backend/data-model.md, 2). `pnpm api:reset` runs it after the tables are made;
-- the engineer moves each part into the migration of its module. The ledger’s own rules are not here yet.

-- One open thing at a time
CREATE UNIQUE INDEX payout_accounts_one_current ON payout_accounts (user_id) WHERE replaced_at IS NULL;
CREATE UNIQUE INDEX payouts_one_open ON payouts (user_id) WHERE status <> 'paid';
CREATE UNIQUE INDEX disputes_one_request ON disputes (order_id) WHERE kind = 'request';
CREATE UNIQUE INDEX subscriptions_one_per_store ON subscriptions (user_id, store_id)
  WHERE tier_id IS NOT NULL AND status NOT IN ('lapsed', 'ended');
CREATE UNIQUE INDEX referral_codes_one_current ON referral_codes (user_id) WHERE retired_at IS NULL;
CREATE UNIQUE INDEX identity_checks_one_person ON identity_checks (kind, number_hmac) WHERE status = 'verified';
CREATE UNIQUE INDEX social_accounts_one_owner ON social_accounts (platform, lower(handle))
  WHERE status = 'verified' AND removed_at IS NULL;
CREATE UNIQUE INDEX featured_slots_one_live ON featured_slots (placement, position) WHERE status = 'live';
CREATE UNIQUE INDEX account_deletions_one_open ON account_deletions (user_id)
  WHERE cancelled_at IS NULL AND completed_at IS NULL;
CREATE UNIQUE INDEX earnings_one_sale ON earnings (order_id) WHERE type IN ('sale', 'tip', 'subscription');
CREATE UNIQUE INDEX feed_weights_one_active ON feed_weights (active) WHERE active;

-- An account belongs to one owner, one campaign, or Nexa; and each exists once
CREATE UNIQUE INDEX ledger_accounts_one ON ledger_accounts (key, provider, owner_id, campaign_id) NULLS NOT DISTINCT;

-- Numbers that can't be wrong
ALTER TABLE ledger_entries ADD CHECK (amount_kobo > 0);
ALTER TABLE payouts ADD CHECK (amount_kobo > 0);
ALTER TABLE refunds ADD CHECK (amount_kobo > 0);
ALTER TABLE ledger_adjustments ADD CHECK (amount_kobo > 0), ADD CHECK (decided_by_id <> proposed_by_id),
  ADD CHECK (debit_account_id <> credit_account_id);
ALTER TABLE airdrops ADD CHECK (amount_kobo > 0), ADD CHECK (decided_by_id <> proposed_by_id);
ALTER TABLE name_claims ADD CHECK (decided_by_id <> filed_by_id);
ALTER TABLE earnings ADD CHECK (net_kobo = gross_kobo - fee_kobo);
ALTER TABLE orders ADD CHECK (price_kobo >= 0 AND platform_fee_kobo >= 0 AND delivery_kobo >= 0 AND courier_kobo >= 0);
ALTER TABLE inventory ADD CHECK (reserved >= 0 AND on_hand >= reserved);
ALTER TABLE stock_reservations ADD CHECK (quantity > 0);
ALTER TABLE budget_reservations ADD CHECK (paid_kobo >= 0 AND paid_kobo <= amount_kobo);
ALTER TABLE campaign_settlements ADD CHECK (paid_kobo >= 0 AND unused_kobo >= 0 AND fee_returned_kobo >= 0);
ALTER TABLE reviews ADD CHECK (stars BETWEEN 1 AND 5);
ALTER TABLE conversations ADD CHECK (user_a_id < user_b_id);
ALTER TABLE rating_summaries ADD CHECK (num_nonnulls(product_id, store_id) = 1);
ALTER TABLE dispute_evidence ADD CHECK (num_nonnulls(dispute_id, return_id) = 1);
ALTER TABLE featured_slots ADD CHECK (num_nonnulls(product_id, collection_id) = 1);

-- Names that differ only in capitals are the same name
CREATE UNIQUE INDEX profiles_username_ci ON profiles (lower(username));
CREATE UNIQUE INDEX stores_slug_ci ON stores (lower(slug));
CREATE UNIQUE INDEX users_email_ci ON users (lower(email));

-- Search
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX search_documents_words ON search_documents USING gin (to_tsvector('simple', text));
CREATE INDEX search_documents_typos ON search_documents USING gin (text gin_trgm_ops);
