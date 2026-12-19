-- FlowFn's D1 jobs table (@flowfn/core 0.1.0, d1SchemaStatements()), which queues the scheduled retention passes
-- (src/lib/server/retention-jobs.ts). Copied unchanged: retention-jobs.test.ts checks it still matches the package.
CREATE TABLE IF NOT EXISTS "flowfn_jobs" (
      queue TEXT NOT NULL,
      id TEXT NOT NULL,
      name TEXT NOT NULL,
      state TEXT NOT NULL,
      priority REAL NOT NULL DEFAULT 0,
      lifo INTEGER NOT NULL DEFAULT 0,
      available_at INTEGER NOT NULL,
      enqueue_order INTEGER NOT NULL,
      finished_on INTEGER,
      lease_token TEXT,
      lease_expires_at INTEGER,
      data TEXT NOT NULL,
      PRIMARY KEY (queue, id)
    );
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "flowfn_jobs_enqueue_order" ON "flowfn_jobs" (enqueue_order);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "flowfn_jobs_claim_order" ON "flowfn_jobs"
      (queue, priority DESC, lifo DESC, (CASE WHEN lifo = 1 THEN -enqueue_order ELSE enqueue_order END))
      WHERE state IN ('waiting', 'delayed');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "flowfn_jobs_state" ON "flowfn_jobs" (queue, state, available_at);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "flowfn_jobs_lease" ON "flowfn_jobs" (queue, lease_expires_at) WHERE state = 'active';
