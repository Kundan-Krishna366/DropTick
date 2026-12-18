import { afterAll, expect, it } from "vitest";
import { getPrismaClient } from "@/lib/db/prisma";
import { redis } from "@/modules/locations/store";
import { advanceSimulation, controlSimulation, simulationSchema, startSimulation } from "./engine";

it.skipIf(!process.env.TEST_DATABASE_URL || !process.env.TEST_REDIS_URL)("serializes reset with a tick and preserves other fleets", async () => {
  const url = new URL(process.env.TEST_DATABASE_URL!);
  if (url.pathname !== "/opsfleet_test" || !process.env.TEST_REDIS_URL?.endsWith("/15")) throw new Error("Use isolated test services");
  process.env.DATABASE_URL = url.href;
  process.env.REDIS_URL = process.env.TEST_REDIS_URL;
  const db = getPrismaClient();
  const control = await db.fleet.create({data:{name:"Independent fleet"}});
  const run = await startSimulation(simulationSchema.parse({name:"Reset test",agents:3,requestsPerMinute:60,disconnectProbability:0}));
  try {
    await advanceSimulation();
    expect(await db.deliveryRequest.count({where:{fleetId:run.fleetId}})).toBe(5);
    expect(await redis().zcard(`opsfleet:{${run.fleetId}}:geo`)).toBe(3);
    await controlSimulation(run.id,"pause");
    await controlSimulation(run.id,"resume");
    await Promise.all([advanceSimulation(),controlSimulation(run.id,"reset")]);
    expect(await redis().exists(`opsfleet:{${run.fleetId}}:geo`)).toBe(0);
    expect(await db.fleet.findUnique({where:{id:run.fleetId}})).toBeNull();
    expect(await db.fleet.findUnique({where:{id:control.id}})).toBeTruthy();
    const [events]=await db.$queryRaw<{count:number}[]>`SELECT count(*)::int AS count FROM "OperationalEvent"
      WHERE topic='opsfleet.simulation.v1' AND entity=${run.id}`;
    expect(events.count).toBeGreaterThanOrEqual(5);
  } finally {
    await db.fleet.deleteMany({where:{id:{in:[run.fleetId,control.id]}}});
    await db.$disconnect();
  }
});

it.skipIf(!process.env.TEST_DATABASE_URL || !process.env.TEST_REDIS_URL)("collects at a local store before completing the customer leg", async () => {
  const url=new URL(process.env.TEST_DATABASE_URL!);
  if(url.pathname!=="/opsfleet_test" || !process.env.TEST_REDIS_URL?.endsWith("/15")) throw new Error("Use isolated test services");
  process.env.DATABASE_URL=url.href;
  process.env.REDIS_URL=process.env.TEST_REDIS_URL;
  const db=getPrismaClient();
  const run=await startSimulation(simulationSchema.parse({name:"Neighborhood test",seed:1,agents:1,requestsPerMinute:1,
    intervalMs:60000,speedKmh:160,failureProbability:0,disconnectProbability:0,completionSeconds:1}));
  try {
    await advanceSimulation();
    const request=await db.deliveryRequest.findFirstOrThrow({where:{fleetId:run.fleetId}});
    expect(request.status).toBe("PACKING");
    expect(request.storeName).toBeTruthy();
    await db.$executeRaw`UPDATE "Simulation" SET due=now() WHERE id=${run.id}`;
    await advanceSimulation();
    const {dispatchRequest}=await import("@/modules/dispatch/dispatch.service");
    const assignment=await dispatchRequest({requestId:request.id},request.id);
    await db.assignment.update({where:{id:assignment.assignmentId},data:{createdAt:new Date(Date.now()-5000)}});
    for(const expected of ["IN_PROGRESS","COMPLETED"]){
      await db.$executeRaw`UPDATE "Simulation" SET due=now() WHERE id=${run.id}`;
      await advanceSimulation();
      expect((await db.deliveryRequest.findUniqueOrThrow({where:{id:request.id}})).status).toBe(expected);
      const location=await redis().hget(`opsfleet:{${run.fleetId}}:latest`,assignment.agentId);
      expect(JSON.parse(location!)).toMatchObject(expected==="IN_PROGRESS"
        ? {latitude:request.pickupLatitude,longitude:request.pickupLongitude}
        : {latitude:request.customerLatitude,longitude:request.customerLongitude});
      expect(request.deliveryAddress).toContain("Faridabad");
    }
  } finally {
    await controlSimulation(run.id,"reset");
    await db.$disconnect();
  }
});

afterAll(async()=>{if(process.env.TEST_DATABASE_URL && process.env.TEST_REDIS_URL)await redis().quit();});
