import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { io } from "socket.io-client";
import { getPrismaClient } from "../src/lib/db/prisma";
import { cookieName,digest } from "../src/lib/auth/session";
import { finishAssignment } from "../src/modules/dispatch/lifecycle";
import { recordLocation,redis,nearbyAgents } from "../src/modules/locations/store";

async function main() {
  const url=new URL(process.env.TEST_DATABASE_URL ?? "");
  if(url.pathname!=="/opsfleet_test" || !process.env.TEST_REDIS_URL?.endsWith("/15")) throw new Error("Select opsfleet_test and Redis DB 15");
  process.env.DATABASE_URL=url.href;
  process.env.REDIS_URL=process.env.TEST_REDIS_URL;
  const db=getPrismaClient();
  const fleet=await db.fleet.create({data:{name:"Live integration "+randomUUID()}});
  const id=randomUUID(), token=randomBytes(32).toString("hex");
  const agent=await db.agent.create({data:{fleetId:fleet.id,name:"Courier",email:id+"@example.test",status:"AVAILABLE",
    currentLatitude:12,currentLongitude:77,lastSeenAt:new Date()}});
  const children=[];
  const socket=io("http://localhost:3091",{autoConnect:false,transports:["websocket"],extraHeaders:{
    Origin:"http://localhost:3000",Cookie:cookieName+"="+token,
  }});
  try {
    await db.$executeRaw`INSERT INTO "Operator" VALUES (${id},${id},'unused','admin')`;
    await db.$executeRaw`INSERT INTO "OperatorSession" VALUES (${digest(token)},${id},now()+interval '1 hour')`;
    for(const name of ["worker","events","gateway"]){
      children.push(spawn(process.execPath,["--import","tsx","processes/"+name+".ts"],{
        env:{...process.env,GATEWAY_PORT:"3091"},stdio:["ignore","ignore","inherit"],
      }));
    }
    function receive<T>(event:string, matches:(value:T)=>boolean=()=>true) {
      return new Promise<T>((resolve,reject)=>{
        const deadline=setTimeout(()=>reject(new Error("Timed out waiting for "+event)),45000);
        const listener=(value:T)=>{
          if(!matches(value))return;
          socket.off(event,listener);clearTimeout(deadline);resolve(value);
        };
        socket.on(event,listener);
      });
    }
    const connected=receive("connect");
    socket.connect();await connected;
    const joined=receive("subscribed");
    socket.emit("subscribe",fleet.id);await joined;
    for(let i=0;!(await nearbyAgents(fleet.id,12,77,1)).includes(agent.id);i++){
      assert.ok(i<60,"worker restores the PostgreSQL snapshot");await delay(250);
    }
    const batch=receive<{agentId:string}[]>("locations");
    await recordLocation(fleet.id,{agentId:agent.id,latitude:12.001,longitude:77,timestamp:new Date().toISOString()});
    assert.equal((await batch)[0].agentId,agent.id);
    const operation = receive<{topic:string;data:{requestId:string}}>("operation",value=>value.topic==="opsfleet.dispatch.v1");
    const request=await db.deliveryRequest.create({data:{fleetId:fleet.id,pickupLatitude:12,pickupLongitude:77}});
    for(let i=0;!(await db.assignment.findFirst({where:{requestId:request.id,status:"ACTIVE"}}));i++){
      assert.ok(i<100,"worker dispatches the pending pickup");await delay(250);
    }
    for(let i=0;;i++){
      const [row]=await db.$queryRaw<{published:Date|null}[]>`SELECT published FROM "OperationalEvent" WHERE entity=${request.id} ORDER BY created DESC LIMIT 1`;
      if(row?.published)break;
      assert.ok(i<100,"outbox publisher delivered the request event");await delay(250);
    }
    const delivered=await operation;
    assert.equal(delivered.data.requestId,request.id);
    const original=await db.assignment.findFirstOrThrow({where:{requestId:request.id,status:"ACTIVE"}});
    const replacement=await db.agent.create({data:{fleetId:fleet.id,name:"Replacement",email:randomUUID()+"@example.test",
      status:"AVAILABLE",currentLatitude:12.002,currentLongitude:77,lastSeenAt:new Date()}});
    await finishAssignment(original.id,"FAILED");
    for(let i=0;;i++){
      const reassigned=await db.assignment.findFirst({where:{requestId:request.id,status:"ACTIVE"}});
      if(reassigned){
        assert.equal(reassigned.agentId,replacement.id);
        await finishAssignment(reassigned.id,"COMPLETED");
        break;
      }
      assert.ok(i<100,"worker reassigns the failed delivery");await delay(250);
    }
    assert.equal((await db.deliveryRequest.findUniqueOrThrow({where:{id:request.id}})).status,"COMPLETED");
    assert.ok(children.every(child=>child.exitCode===null && child.signalCode===null),"all services remain healthy");
    console.log("PASS failure, automatic reassignment, completion, snapshot restoration, authenticated room, location broadcast, queued dispatch, Kafka publication");
  } finally {
    socket.close();
    const shutdown=await Promise.all(children.map(async child=>{
      if(child.exitCode!==null || child.signalCode!==null)return child.exitCode;
      const stopped=once(child,"exit");child.kill("SIGTERM");const [code]=await stopped;return code;
    }));
    await db.fleet.delete({where:{id:fleet.id}});
    await db.$executeRaw`DELETE FROM "Operator" WHERE id=${id}`;
    await redis().del(...["geo","heartbeat","latest","timestamps"].map(s=>`opsfleet:{${fleet.id}}:${s}`));
    await redis().quit();await db.$disconnect();
    assert.ok(shutdown.every(code=>code===0),"every service shuts down cleanly: "+JSON.stringify(shutdown));
  }
}
void main();
