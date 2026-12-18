BEGIN;
CREATE EXTENSION IF NOT EXISTS postgis;

ALTER TABLE "Agent" ADD COLUMN "location" geography(Point,4326)
GENERATED ALWAYS AS (CASE WHEN "currentLatitude" BETWEEN -90 AND 90 AND "currentLongitude" BETWEEN -180 AND 180
  THEN ST_SetSRID(ST_MakePoint("currentLongitude", "currentLatitude"),4326)::geography END) STORED;

ALTER TABLE "DeliveryRequest" ADD COLUMN "pickup" geography(Point,4326)
GENERATED ALWAYS AS (CASE WHEN "pickupLatitude" BETWEEN -90 AND 90 AND "pickupLongitude" BETWEEN -180 AND 180
  THEN ST_SetSRID(ST_MakePoint("pickupLongitude", "pickupLatitude"),4326)::geography END) STORED;

CREATE INDEX "Agent_location_gist" ON "Agent" USING gist ("location") WHERE "status" = 'AVAILABLE';
CREATE INDEX "DeliveryRequest_pickup_gist" ON "DeliveryRequest" USING gist ("pickup");
COMMIT;
