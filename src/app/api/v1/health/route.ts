import { successResponse } from "@/lib/api/responses";

export function GET() {
  return successResponse({
      service: "opsfleet-api",
      status: "healthy",
      timestamp: new Date().toISOString(),
  });
}
