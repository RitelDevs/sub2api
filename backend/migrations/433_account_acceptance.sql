CREATE TABLE IF NOT EXISTS account_acceptance_runs (
    id uuid PRIMARY KEY,
    account_id bigint NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    actor_id bigint NOT NULL,
    model text NOT NULL,
    protocol text NOT NULL,
    suite text NOT NULL,
    revision text NOT NULL,
    estimate text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    claimed_at timestamptz,
    outcome text NOT NULL DEFAULT 'pending',
    requests integer NOT NULL DEFAULT 0,
    finished_at timestamptz
);
CREATE INDEX IF NOT EXISTS account_acceptance_recent ON account_acceptance_runs
    (account_id,model,protocol,claimed_at DESC) WHERE claimed_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS account_acceptance_pending ON account_acceptance_runs
    (account_id,created_at) WHERE claimed_at IS NULL;
