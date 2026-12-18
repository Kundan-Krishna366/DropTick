import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { getPrismaClient } from "@/lib/db/prisma";

const derive = promisify(scrypt);
export type Operator = { id: string; role: "admin" | "manager" | "observer" };
export const cookieName = "opsfleet_session";
export const digest = (token: string) => createHash("sha256").update(token).digest("hex");

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = await derive(password, salt, 64) as Buffer;
  return salt + "." + hash.toString("hex");
}

export async function login(email: string, password: string) {
  const db = getPrismaClient();
  const [operator] = await db.$queryRaw<(Operator & {hash: string})[]>`
    SELECT id,role,hash FROM "Operator" WHERE email = ${email.toLowerCase()}`;
  const [salt, hash] = operator?.hash.split(".") ?? ["missing", "00".repeat(64)];
  const candidate = await derive(password, salt, 64) as Buffer;
  if (!timingSafeEqual(candidate, Buffer.from(hash, "hex")) || !operator) return null;
  const token = randomBytes(32).toString("hex");
  await db.$executeRaw`INSERT INTO "OperatorSession" VALUES
    (${digest(token)}, ${operator.id}, now() + interval '8 hours')`;
  return token;
}

export async function session(token: string | undefined) {
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const [operator] = await getPrismaClient().$queryRaw<Operator[]>`
    SELECT o.id,o.role FROM "OperatorSession" s JOIN "Operator" o ON s."operatorId" = o.id
    WHERE s.digest = ${digest(token)} AND s.expires > now()`;
  return operator ?? null;
}

export async function hasAccess(operator: Operator, fleetId: string) {
  if (operator.role === "admin") return true;
  const rows = await getPrismaClient().$queryRaw`SELECT 1 FROM "FleetAccess"
    WHERE "operatorId" = ${operator.id} AND "fleetId" = ${fleetId}`;
  return Array.isArray(rows) && rows.length > 0;
}
