CREATE TABLE "Simulation" (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "fleetId" text NOT NULL UNIQUE REFERENCES "Fleet"(id) ON DELETE CASCADE,
  state text NOT NULL DEFAULT 'running',
  config jsonb NOT NULL,
  tick integer NOT NULL DEFAULT 0,
  due timestamptz NOT NULL DEFAULT now()
);
