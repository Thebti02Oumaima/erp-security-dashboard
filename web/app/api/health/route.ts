import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    service: "erp-security-dashboard-web",
    timestamp: new Date().toISOString(),
  });
}
