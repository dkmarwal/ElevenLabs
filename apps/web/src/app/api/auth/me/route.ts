import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth";

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) {
    return NextResponse.json({ authenticated: false, user: null, workspace: null }, { status: 200 });
  }
  return NextResponse.json({ authenticated: true, ...ctx });
}
