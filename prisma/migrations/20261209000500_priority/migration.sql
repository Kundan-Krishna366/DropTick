ALTER TABLE "DeliveryRequest" ADD COLUMN priority integer NOT NULL DEFAULT 0 CHECK (priority BETWEEN 0 AND 9);
ALTER TABLE "Agent" ADD COLUMN "lastSeenAt" timestamptz;
