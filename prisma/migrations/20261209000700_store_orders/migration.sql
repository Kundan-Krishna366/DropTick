ALTER TYPE "DeliveryRequestStatus" ADD VALUE 'PACKING';
ALTER TABLE "DeliveryRequest" ADD COLUMN "customerLatitude" double precision,
  ADD COLUMN "customerLongitude" double precision, ADD COLUMN "storeName" text;
