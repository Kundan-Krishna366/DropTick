CREATE TABLE "Operator" (
  id text PRIMARY KEY, email text UNIQUE NOT NULL, hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('admin','manager','observer'))
);
CREATE TABLE "FleetAccess" (
  "operatorId" text REFERENCES "Operator" ON DELETE CASCADE,
  "fleetId" text REFERENCES "Fleet" ON DELETE CASCADE,
  PRIMARY KEY ("operatorId","fleetId")
);
CREATE TABLE "OperatorSession" (
  digest text PRIMARY KEY, "operatorId" text NOT NULL REFERENCES "Operator" ON DELETE CASCADE,
  expires timestamptz NOT NULL
);
