import { cookies } from "next/headers";
import { cookieName, session } from "@/lib/auth/session";
import { ApplicationError } from "@/lib/api/application-error";
import { errorResponse, successResponse } from "@/lib/api/responses";
import { getPrismaClient } from "@/lib/db/prisma";

export async function GET() {
  try {
    const operator = await session((await cookies()).get(cookieName)?.value);
    if (!operator) throw new ApplicationError("Sign in to continue", "UNAUTHENTICATED", 401);
    const db = getPrismaClient();
    const fleets = await db.$queryRaw<{id:string;name:string;simulated:boolean}[]>`
      SELECT f.id, f.name, (s.id IS NOT NULL) AS simulated
      FROM "Fleet" f LEFT JOIN "Simulation" s ON s."fleetId" = f.id
      WHERE ${operator.role === "admin"} OR EXISTS (
        SELECT 1 FROM "FleetAccess" a WHERE a."fleetId" = f.id AND a."operatorId" = ${operator.id}
      ) ORDER BY f.name, f.id`;
    return successResponse({role: operator.role, fleets});
  } catch (error) {
    return errorResponse(error);
  }
}
