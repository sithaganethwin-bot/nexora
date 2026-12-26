"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isOwnerEmailAllowed } from "@/lib/supabase/config";
import { logActivity } from "./activity";

const SignInSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(6, "Password must be at least 6 characters."),
});

const UpdatePasswordSchema = z
  .object({
    newPassword: z
      .string()
      .min(10, "New password must be at least 10 characters.")
      .max(128, "Password must be 128 characters or fewer."),
    confirmPassword: z.string().min(1, "Please confirm your new password."),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export async function signInAction(input: { email: string; password: string }) {
  const parsed = SignInSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Invalid credentials." };
  }

  if (!isOwnerEmailAllowed(parsed.data.email)) {
    return {
      ok: false as const,
      error: "Access denied. This dashboard is restricted to the configured private owner.",
    };
  }

  const supabase = await createClient();
  if (!supabase) {
    return {
      ok: false as const,
      error: "Supabase is not configured. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local.",
    };
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error || !data.user) {
    return {
      ok: false as const,
      error: error?.message ?? "Authentication failed.",
    };
  }

  await logActivity(supabase, data.user.id, {
    entityType: "auth",
    action: "owner_signed_in",
    severity: "info",
    message: `Owner signed in (${data.user.email ?? "unknown"}).`,
  });

  revalidatePath("/", "layout");
  return { ok: true as const };
}

export async function signOutAction() {
  const supabase = await createClient();
  if (supabase) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      await logActivity(supabase, user.id, {
        entityType: "auth",
        action: "owner_signed_out",
        severity: "info",
        message: "Owner signed out of NEXORA.",
      });
    }
    await supabase.auth.signOut();
  }
  revalidatePath("/", "layout");
  redirect("/login");
}

export async function updateOwnerPasswordAction(input: {
  newPassword: string;
  confirmPassword: string;
}) {
  const parsed = UpdatePasswordSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      error: parsed.error.issues[0]?.message ?? "Invalid password.",
    };
  }

  const supabase = await createClient();
  if (!supabase) {
    return {
      ok: false as const,
      error: "Supabase is not configured.",
    };
  }

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user || !isOwnerEmailAllowed(user.email)) {
    return {
      ok: false as const,
      error: "Unauthorized workspace owner session.",
    };
  }

  const { error } = await supabase.auth.updateUser({
    password: parsed.data.newPassword,
  });

  if (error) {
    return {
      ok: false as const,
      error: error.message || "Failed to update password.",
    };
  }

  await logActivity(supabase, user.id, {
    entityType: "auth",
    action: "owner_password_updated",
    severity: "info",
    message: "Workspace owner updated account password.",
  });

  return { ok: true as const };
}
