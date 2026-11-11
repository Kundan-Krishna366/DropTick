import { errorResponse, successResponse } from "@/lib/api/responses";
import { getPrismaClient } from "@/lib/db/prisma";

export async function GET() {
  try {
    await getPrismaClient().$queryRaw`SELECT 1`;

    return successResponse({
      service: "opsfleet-api",
      database: "connected",
      status: "ready",
    });
  } catch (error) {
    return errorResponse(error);
  }
}
