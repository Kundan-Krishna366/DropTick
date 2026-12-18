import "dotenv/config";
import { Kafka } from "kafkajs";
import { ensureTopics } from "./topics";
import { setTimeout as delay } from "node:timers/promises";
import { getPrismaClient } from "../src/lib/db/prisma";

const db = getPrismaClient();
const kafka = new Kafka({clientId:"opsfleet-outbox",brokers:(process.env.KAFKA_BROKERS ?? "localhost:9092").split(",")});
const producer = kafka.producer();
let running = true;
process.once("SIGTERM",()=>{running=false;});
process.once("SIGINT",()=>{running=false;});
type EventRow = {id:string; topic:string; entity:string; payload:Record<string,unknown>};
async function publish() {
  await ensureTopics(kafka);
  await producer.connect();
  try {
    while (running) {
      const rows = await db.$queryRaw<EventRow[]>`SELECT id,topic,entity,payload FROM "OperationalEvent"
        WHERE published IS NULL ORDER BY created,id LIMIT 500`;
      if (rows.length) {
        const batches=Map.groupBy(rows,row=>row.topic);
        await producer.sendBatch({topicMessages:Array.from(batches,([topic,batch])=>({
          topic,messages:batch.map(row=>({key:row.entity,value:JSON.stringify({id:row.id,...row.payload})}))
        }))});
        await db.$executeRaw`UPDATE "OperationalEvent" SET published=now() WHERE id=ANY(${rows.map(row=>row.id)}::uuid[])`;
      }
      if (!rows.length) await delay(250);
    }
  } finally {
    await producer.disconnect();
    await db.$disconnect();
  }
}
void publish();
