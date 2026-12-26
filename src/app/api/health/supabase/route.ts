import { NextResponse } from "next/server";
import { getAuthenticatedOwner } from "@/lib/supabase/server";

export async function GET() {
  const { supabase, user, configured } = await getAuthenticatedOwner();

  if (!configured || !supabase) {
    return NextResponse.json(
      {
        status: "unconfigured",
        message: "Supabase environment variables are not configured.",
      },
      { status: 503 }
    );
  }

  if (!user) {
    return NextResponse.json(
      { status: "unauthenticated", message: "Owner session required." },
      { status: 401 }
    );
  }

  const { error } = await supabase
    .from("providers")
    .select("id", { count: "exact", head: true });

  if (error) {
    console.error("[NEXORA] Supabase health check query failed", {
      code: error.code ?? null,
      message: error.message,
    });
    return NextResponse.json(
      {
        status: "error",
        message: "Database health check failed.",
      },
      { status: 500 }
    );
  }

  return NextResponse.json({
    status: "connected",
    owner: user.email,
  });
}
