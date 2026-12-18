import { spawnNode, travelMetres, idleRoute } from "./mobility";
import { storeOrder } from "@/modules/requests/store-order";
import { hubs, localStores, advanceToward } from "./geography";
import { createHash } from "node:crypto";
import { z } from "zod";
import { getPrismaClient } from "@/lib/db/prisma";
import { ApplicationError } from "@/lib/api/application-error";
import { closestNode, nodes, roadPath, walkRoad, type Coordinate } from "./roads";
import { recordLocations, redis, storedLocationSchema, type Location } from "@/modules/locations/store";
import { finishAssignmentInTransaction } from "@/modules/dispatch/lifecycle";

export const simulationSchema=z.strictObject({
  market:z.literal("faridabad").default("faridabad"),
  name:z.string().trim().min(1).max(80), agents:z.number().int().min(1).max(10000).default(20),
  seed:z.number().int().default(()=>Math.floor(Math.random()*2147483647)), intervalMs:z.number().int().min(500).max(60000).default(5000),
  requestsPerMinute:z.number().min(0).max(6000).default(12), speedKmh:z.number().min(0).max(160).default(30),
  completionSeconds:z.number().min(1).max(3600).default(60), failureProbability:z.number().min(0).max(1).default(0.01),
  disconnectProbability:z.number().min(0).max(1).default(0.01),
});
type Config=z.infer<typeof simulationSchema>;
type Run={id:string;fleetId:string;state:string;config:Config;tick:number};
export function sample(seed:number,tick:number,index:number) {
  return createHash("sha256").update([seed,tick,index].join("/")).digest().readUInt32LE()/4294967296;
}
function position(config:Config,tick:number,index:number) {
  if(config.market==="faridabad"){
    const [latitude,longitude]=nodes[spawnNode(index,sample(config.seed,0,index))];
    return {latitude,longitude};
  }
  const phase=sample(config.seed,0,index)*2*Math.PI;
  const angle=phase+tick*config.intervalMs*config.speedKmh/3600000;
  const city=hubs[index%hubs.length];
  return {latitude:city.lat-.025+0.05*sample(config.seed,1,index)+Math.sin(angle)/111,
    longitude:city.lng-.025+0.05*sample(config.seed,2,index)+Math.cos(angle)/98};
}
export async function startSimulation(config:Config) {
  return getPrismaClient().$transaction(async tx=>{
    const fleet=await tx.fleet.create({data:{name:config.name}});
    const [run]=await tx.$queryRaw<Run[]>`INSERT INTO "Simulation" ("fleetId",config)
      VALUES (${fleet.id},${JSON.stringify(config)}::jsonb) RETURNING *`;
    for(let offset=0;offset<config.agents;offset+=500){
      await tx.agent.createMany({data:Array.from({length:Math.min(500,config.agents-offset)},(_,i)=>{
        const index=offset+i, point=position(config,0,index);
        return {fleetId:fleet.id,name:(config.market==="faridabad"?localStores[index%localStores.length]:hubs[index%hubs.length]).name+" Courier "+(index+1),email:index+"@"+fleet.id+".example",status:"AVAILABLE" as const,
          currentLatitude:point.latitude,currentLongitude:point.longitude};
      })});
    }
    return run;
  },{timeout:60000});
}
export async function controlSimulation(id:string,action:"pause"|"resume"|"stop"|"reset") {
  const result=await getPrismaClient().$transaction(async tx=>{
    const [run]=await tx.$queryRaw<Run[]>`SELECT * FROM "Simulation" WHERE id=${id} FOR UPDATE`;
    if(!run)throw new ApplicationError("Simulation not found","SIMULATION_NOT_FOUND",404);
    if(action==="reset"){
      await tx.fleet.delete({where:{id:run.fleetId}});
      return {id,state:"reset",fleetId:run.fleetId};
    }
    const state={pause:"paused",resume:"running",stop:"stopped"}[action];
    await tx.$executeRaw`UPDATE "Simulation" SET state=${state},due=now() WHERE id=${id}`;
    return {id,state};
  });
  if(result.fleetId){
    const prefix = "opsfleet:{"+result.fleetId+"}:";
    await redis().del(...["geo","heartbeat","latest","timestamps"].map(key=>prefix+key));
  }
  return {id,state:result.state};
}
export async function advanceSimulation() {
  return getPrismaClient().$transaction(async db=>{
    const [run]=await db.$queryRaw<Run[]>`UPDATE "Simulation" SET tick=tick+1,
      due=now()+((config->>'intervalMs')::int * interval '1 millisecond')
      WHERE id=(SELECT id FROM "Simulation" WHERE state='running' AND due<=now() ORDER BY due LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING *`;
    if(!run)return;
    const {config,tick,fleetId}=run;
    const agents=await db.agent.findMany({where:{fleetId},orderBy:{email:"asc"},select:{id:true,email:true,status:true,currentLatitude:true,currentLongitude:true}});
    const active=await db.assignment.findMany({where:{request:{fleetId},status:"ACTIVE"},include:{request:true},orderBy:{id:"asc"}});
    const trips=new Map(active.map(row=>[row.agentId,row]));
    const reached=new Set<string>();
    const latest=agents.length?await redis().hmget(`opsfleet:{${fleetId}}:latest`,...agents.map(agent=>agent.id)):[];
    const timestamp=new Date().toISOString();
    const updates: Location[]=[];
    const arrivalsByAgent=new Map<string,string>();
    const returning:string[]=[];
    for(const [i,agent] of agents.entries()){
      const index=Number.parseInt(agent.email,10);
      if(!Number.isFinite(index)||sample(config.seed,tick,index)<config.disconnectProbability)continue;
      const trip=trips.get(agent.id);
      let target=trip?.request.pickupLatitude!=null && trip.request.pickupLongitude!=null
        ? {latitude:trip.request.pickupLatitude,longitude:trip.request.pickupLongitude} : position(config,tick,index);
      if(config.market==="faridabad" && trip?.request.status==="IN_PROGRESS"){
        const hash=createHash("sha256").update(trip.requestId).digest();
        const bearing=2*Math.PI*hash.readUInt16BE(0)/65536;
        const km=0.3+1.2*hash.readUInt16BE(2)/65535;
        target={latitude:target.latitude+km*Math.cos(bearing)/111.32,
          longitude:target.longitude+km*Math.sin(bearing)/(111.32*Math.cos(target.latitude*Math.PI/180))};
      }
      if(trip?.request.status==="IN_PROGRESS" && trip.request.customerLatitude!=null && trip.request.customerLongitude!=null)
        target={latitude:trip.request.customerLatitude,longitude:trip.request.customerLongitude};
      const raw=latest[i];
      const previous=raw ? storedLocationSchema.parse(JSON.parse(raw)) : null;
      const start=previous??{latitude:agent.currentLatitude??target.latitude,longitude:agent.currentLongitude??target.longitude};
      const km=config.speedKmh*config.intervalMs/3600000;
      if(config.market==="faridabad"){
        const origin:Coordinate=[start.latitude,start.longitude];
        const remaining=previous?.route;
        const next=remaining?.[0]??closestNode(origin);
        const end=trip ? closestNode([target.latitude,target.longitude]) : next;
        if(next<0 || end<0)continue;
        const route=trip
          ? remaining?.at(-1)===end ? remaining : roadPath(next,end)
          : previous?.idle && remaining?.length ? remaining : idleRoute(next,sample(config.seed,tick,-index-1));
        if(!route?.length)continue;
        const traffic=sample(config.seed,trip ? tick : Math.floor((tick+index%5)/5),index+config.agents*2);
        const budget=travelMetres(config.speedKmh,config.intervalMs,sample(config.seed,-1,index),traffic,!!trip);
        const point=walkRoad(remaining?.length?origin:nodes[next],route,budget);
        updates.push({agentId:agent.id,timestamp,...point,idle:!trip});
        if(trip && !point.route.length)arrivalsByAgent.set(agent.id,trip.id);
      }else{
        const point=advanceToward(start,target,km);
        updates.push({agentId:agent.id,timestamp,...point});
        if(trip && point===target)arrivalsByAgent.set(agent.id,trip.id);
      }
      if(agent.status==="OFFLINE")returning.push(agent.id);
    }
    const accepted=await recordLocations(fleetId,updates);
    for(const [agentId,tripId] of arrivalsByAgent)if(accepted.has(agentId))reached.add(tripId);
    if(returning.length)await db.agent.updateMany({where:{id:{in:returning},status:"OFFLINE",assignments:{none:{status:"ACTIVE"}}},data:{status:"AVAILABLE"}});
    await db.deliveryRequest.updateMany({where:{fleetId,status:"PACKING"},data:{status:"PENDING"}});
    const rate=config.requestsPerMinute*config.intervalMs/60000;
    const arrivals=Math.floor(tick*rate)-Math.floor((tick-1)*rate);
    if(arrivals)await db.deliveryRequest.createMany({data:Array.from({length:arrivals},(_,i)=>{
      const serial=Math.floor((tick-1)*rate)+i;
      if(config.market==="faridabad"){
        const store=localStores[serial%Math.min(config.agents,localStores.length)];
        const angle=sample(config.seed,serial,10)*2*Math.PI;
        const km=0.3+1.2*sample(config.seed,serial,11);
        const doorstep=closestNode([store.lat+km*Math.cos(angle)/111.32,
          store.lng+km*Math.sin(angle)/(111.32*Math.cos(store.lat*Math.PI/180))]);
        const order=storeOrder(...nodes[doorstep]);
        return {fleetId,...order,deliveryAddress:"Demo home "+(serial+1)+", "+order.storeName+", Faridabad"};
      }
      const point=position(config,tick+17,serial%config.agents);
      point.latitude+=0.004;
      return {fleetId,pickupLatitude:point.latitude,pickupLongitude:point.longitude};
    })});
    for(const [i,assignment] of active.entries()){
      if(sample(config.seed,tick,i+config.agents)<config.failureProbability)await finishAssignmentInTransaction(db,assignment.id,"FAILED");
      else if(config.market==="faridabad" && reached.has(assignment.id) && assignment.request.status==="ASSIGNED"){
        await db.deliveryRequest.updateMany({where:{id:assignment.requestId,status:"ASSIGNED"},data:{status:"IN_PROGRESS"}});
      }
      else if(reached.has(assignment.id) && Date.now()-assignment.createdAt.getTime()>=config.completionSeconds*1000)await finishAssignmentInTransaction(db,assignment.id,"COMPLETED");
    }
  },{timeout:60000});
}
