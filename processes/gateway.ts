import "dotenv/config";
import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import { Kafka } from "kafkajs";
import { ensureTopics, topics } from "./topics";
import { z } from "zod";
import { cookieName, hasAccess, session } from "../src/lib/auth/session";
import { getPrismaClient } from "../src/lib/db/prisma";
import { redis, storedLocationSchema, type Location } from "../src/modules/locations/store";

const origin = process.env.APP_ORIGIN ?? "http://localhost:3000";
const io = new Server(Number(process.env.GATEWAY_PORT ?? 3001),{
  cors:{origin,credentials:true}, allowRequest:(request,accept)=>accept(null,request.headers.origin===origin),
});
const pub = redis();
const sub = pub.duplicate();
const locations = pub.duplicate();
const pending = new Map<string,Map<string,Location>>();
const updateSchema = z.object({fleetId:z.string(),location:storedLocationSchema});
locations.on("message",(_channel,raw)=>{
  const update=updateSchema.safeParse(JSON.parse(raw));
  if(!update.success)return;
  const {fleetId,location}=update.data;
  const batch=pending.get(fleetId) ?? new Map<string,Location>();
  if(location.idle)delete location.route;
  batch.set(location.agentId,location);
  pending.set(fleetId,batch);
});
const agentChanges=new Set<string>();
const broadcast=setInterval(()=>{
  for(const fleetId of agentChanges)io.to(fleetId).emit("operation",{topic:"opsfleet.agent.v1",operation:"refresh",data:{fleetId}});
  agentChanges.clear();
  for(const [fleetId,batch] of pending) io.local.to(fleetId).emit("locations",Array.from(batch.values()));
  pending.clear();
},250);
io.adapter(createAdapter(pub,sub));
io.use(async (socket,next)=>{
  try {
    const token = socket.handshake.headers.cookie?.split(/;\s*/).find(c=>c.startsWith(cookieName+"="))?.slice(cookieName.length+1);
    const operator = await session(token);
    if (!operator) return next(new Error("Session expired"));
    socket.data.token = token;
    next();
  } catch {next(new Error("Authentication unavailable"));}
});
io.on("connection",socket=>{
  socket.on("subscribe",async (fleetId:unknown)=>{
    const operator = await session(socket.data.token);
    if (!operator || typeof fleetId!=="string" || !await hasAccess(operator,fleetId)) return socket.disconnect();
    for (const room of socket.rooms) if(room!==socket.id) await socket.leave(room);
    await socket.join(fleetId);
    socket.emit("subscribed",fleetId);
  });
  const expiry = setInterval(async()=>{if(!await session(socket.data.token))socket.disconnect();},30000);
  socket.on("disconnect",()=>clearInterval(expiry));
});
const event = z.object({id:z.uuid(),version:z.literal(1),operation:z.string(),data:z.object({id:z.string(),fleetId:z.string().optional(),requestId:z.string().optional()}).passthrough()});
const kafka = new Kafka({clientId:"opsfleet-gateway",brokers:(process.env.KAFKA_BROKERS??"localhost:9092").split(",")});
const consumer = kafka.consumer({groupId:"opsfleet-gateway-v1"});
async function start() {
  await locations.subscribe("opsfleet.locations.v1");
  await ensureTopics(kafka);
  await consumer.connect();
  await consumer.subscribe({topics,fromBeginning:true});
  await consumer.run({eachMessage:async({message,topic})=>{
    const value = event.parse(JSON.parse(message.value!.toString()));
    const fleet = value.data.fleetId ?? (value.data.requestId && (await getPrismaClient().deliveryRequest.findUnique({where:{id:value.data.requestId},select:{fleetId:true}}))?.fleetId);
    if(fleet && topic==="opsfleet.agent.v1")agentChanges.add(fleet);
    else if(fleet) io.to(fleet).emit("operation",{topic,...value});
  }});
}
const started = start();
const stop = async()=>{clearInterval(broadcast);await started;await consumer.stop();await consumer.disconnect();await io.close();await locations.quit();await sub.quit();await pub.quit();await getPrismaClient().$disconnect();};
process.once("SIGTERM",stop);
process.once("SIGINT",stop);
