"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Lock, ShieldCheck, ArrowRight, Loader2, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import { signInAction } from "@/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const initialError = React.useMemo(() => {
    const code = searchParams.get("error");
    if (code === "unauthorized_owner") {
      return "This account is not authorized as the private workspace owner.";
    }
    if (code === "registration_disabled") {
      return "Public user registration is disabled. Sign in with your private owner account.";
    }
    if (code === "auth_callback_failed") {
      return "Authentication callback failed. Please sign in with email and password.";
    }
    return null;
  }, [searchParams]);

  const [error, setError] = React.useState<string | null>(initialError);
  const [loading, setLoading] = React.useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await signInAction({ email, password });
      if (!res.ok) {
        setError(res.error);
        toast.error(res.error);
        return;
      }
      toast.success("Signed in to NEXORA");
      const next = searchParams.get("next") || "/";
      router.push(next.startsWith("/") ? next : "/");
      router.refresh();
    } catch {
      setError("Network error while signing in.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F8FAFC] px-4 py-12">
      <div className="mb-6 flex items-center gap-2.5">
        <div className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[#0B1120] text-white shadow-sm">
          <span className="text-sm font-bold tracking-tight">N</span>
        </div>
        <div>
          <p className="text-sm font-bold tracking-[0.14em] text-[#111827]">NEXORA</p>
          <p className="text-[11px] text-[#64748B]">Private Campaign Control</p>
        </div>
      </div>

      <Card className="w-full max-w-sm">
        <CardHeader>
          <div className="mb-1 flex items-center gap-2 text-xs font-medium text-[#635BFF]">
            <Lock className="h-3.5 w-3.5" />
            Single-Owner Access
          </div>
          <CardTitle>Sign in to your workspace</CardTitle>
          <CardDescription>
            Public registration is disabled. Sign in with your Supabase owner credentials.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {error ? (
            <div className="mb-4 flex items-start gap-2 rounded-[10px] border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#B91C1C]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">Owner Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="owner@domain.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                placeholder="••••••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Verifying...
                </>
              ) : (
                <>
                  Sign in
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </Button>
          </form>

          <div className="mt-5 flex items-center gap-2 border-t border-[#F1F5F9] pt-4 text-[11px] text-[#64748B]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#16A34A] shrink-0" />
            <span>Protected by Supabase SSR Auth & Row Level Security.</span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export default function LoginPage() {
  return (
    <React.Suspense fallback={<div className="min-h-screen bg-[#F8FAFC]" />}>
      <LoginForm />
    </React.Suspense>
  );
}
