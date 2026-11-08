import { NextResponse } from "next/server";

export function GET() {
  return NextResponse.json({
    success: true,
    data: {
      service: "opsfleet-api",
      status: "healthy",
      timestamp: new Date().toISOString(),
    },
  });
}
