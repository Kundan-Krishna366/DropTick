import { cookies } from "next/headers";
import { errorResponse, successResponse } from "@/lib/api/responses";
import { cookieName, digest } from "@/lib/auth/session";
import { getPrismaClient } from "@/lib/db/prisma";

export async function POST() {
  try {
    const token = (await cookies()).get(cookieName)?.value;
    if (token) {
      await getPrismaClient().$executeRaw`DELETE FROM "OperatorSession" WHERE digest = ${digest(token)}`;
    }
    const response = successResponse({ authenticated: false });
    response.cookies.delete(cookieName);
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}
