CREATE TABLE "OperationalEvent" (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  topic text NOT NULL,
  entity text NOT NULL,
  payload jsonb NOT NULL,
  created timestamptz NOT NULL DEFAULT now(),
  published timestamptz
);
CREATE INDEX operational_outbox_pending ON "OperationalEvent"(created) WHERE published IS NULL;
CREATE FUNCTION record_operational_event() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE document jsonb := to_jsonb(NEW) - 'location' - 'pickup' - 'email';
BEGIN
  INSERT INTO "OperationalEvent"(topic,entity,payload)
    VALUES (TG_ARGV[0],NEW.id,jsonb_build_object('version',1,'operation',TG_OP,'data',document));
  RETURN NEW;
END $$;
CREATE TRIGGER agent_events AFTER INSERT OR UPDATE ON "Agent" FOR EACH ROW EXECUTE FUNCTION record_operational_event('opsfleet.agent.v1');
CREATE TRIGGER request_events AFTER INSERT OR UPDATE ON "DeliveryRequest" FOR EACH ROW EXECUTE FUNCTION record_operational_event('opsfleet.request.v1');
CREATE TRIGGER assignment_events AFTER INSERT OR UPDATE ON "Assignment" FOR EACH ROW EXECUTE FUNCTION record_operational_event('opsfleet.assignment.v1');
