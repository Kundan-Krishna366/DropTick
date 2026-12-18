CREATE FUNCTION record_dispatch_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO "OperationalEvent"(topic,entity,payload)
    VALUES ('opsfleet.dispatch.v1',NEW."requestId",jsonb_build_object(
      'version',1,'operation',NEW."resultCode",'data',jsonb_build_object(
        'id',NEW.id,'requestId',NEW."requestId",'assignmentId',NEW."assignmentId",
        'agentId',NEW."selectedAgentId",'distanceKm',NEW."distanceKm")));
  RETURN NEW;
END $$;

CREATE TRIGGER dispatch_events AFTER UPDATE OF "resultCode" ON "DispatchIdempotency"
FOR EACH ROW WHEN (OLD."resultCode" IS DISTINCT FROM NEW."resultCode")
EXECUTE FUNCTION record_dispatch_event();

CREATE FUNCTION record_simulation_event() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE run "Simulation"%ROWTYPE;
BEGIN
  IF TG_OP='DELETE' THEN run=OLD; ELSE run=NEW; END IF;
  INSERT INTO "OperationalEvent"(topic,entity,payload)
    VALUES ('opsfleet.simulation.v1',run.id,jsonb_build_object(
      'version',1,'operation',TG_OP,'data',jsonb_build_object(
        'id',run.id,'fleetId',run."fleetId",'tick',run.tick,'state',run.state)));
  RETURN NULL;
END $$;

CREATE TRIGGER simulation_events AFTER INSERT OR UPDATE OR DELETE ON "Simulation"
FOR EACH ROW EXECUTE FUNCTION record_simulation_event();
