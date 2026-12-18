import "dotenv/config";
import { demoLogin } from "../src/lib/auth/demo";
import { randomUUID } from "node:crypto";
import { hashPassword } from "../src/lib/auth/session";
import { getPrismaClient } from "../src/lib/db/prisma";

async function seed() {
  const demo = process.argv.includes("--demo");
  const email = demo ? demoLogin.email : process.env.SEED_EMAIL?.trim().toLowerCase();
  const password = demo ? demoLogin.password : process.env.SEED_PASSWORD;
  if (!email || !password || (!demo && password.length < 12)) throw new Error("Set SEED_EMAIL and a SEED_PASSWORD of at least 12 characters");
  await getPrismaClient().$executeRaw`INSERT INTO "Operator" (id,email,hash,role)
    VALUES (${randomUUID()},${email},${await hashPassword(password)},'admin') ON CONFLICT (email) DO NOTHING`;
}
seed().finally(() => getPrismaClient().$disconnect());
