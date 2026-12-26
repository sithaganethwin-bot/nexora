import { CheckCircle2, Lock, ShieldCheck, XCircle } from "lucide-react";
import { getWorkspaceContext } from "@/lib/data";
import { isEncryptionConfigured } from "@/lib/crypto";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { OwnerSecurityCard } from "@/components/settings/owner-security-card";

export default async function SettingsPage() {
  const { configured, userEmail } = await getWorkspaceContext();
  const encryptionReady = isEncryptionConfigured();
  const ownerEmailLock = Boolean(process.env.NEXORA_OWNER_EMAIL?.trim());

  const checks = [
    {
      label: "Supabase Project Connection",
      description: "NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY",
      ok: configured,
    },
    {
      label: "AES-256-GCM Credential Encryption",
      description: "NEXORA_ENCRYPTION_KEY (64-char hex key, server-side only)",
      ok: encryptionReady,
    },
    {
      label: "Single-Owner Email Lock",
      description: "NEXORA_OWNER_EMAIL restricts login to one private account",
      ok: ownerEmailLock,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-[-0.02em] text-[#111827]">
          Settings
        </h1>
        <p className="mt-0.5 text-xs text-[#64748B]">
          Private single-owner workspace configuration, security posture, and environment verification.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#635BFF]" />
              Environment & Security Readiness
            </CardTitle>
            <CardDescription>
              Server-side configuration status (secrets are never displayed).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {checks.map((item) => (
              <div
                key={item.label}
                className="flex items-start justify-between gap-3 rounded-[10px] border border-[#E5E7EB] bg-[#F8FAFC] p-3.5"
              >
                <div>
                  <p className="text-xs font-semibold text-[#111827]">
                    {item.label}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#64748B]">
                    {item.description}
                  </p>
                </div>
                {item.ok ? (
                  <Badge variant="success">
                    <CheckCircle2 className="h-3 w-3" />
                    Ready
                  </Badge>
                ) : (
                  <Badge variant="warning">
                    <XCircle className="h-3 w-3" />
                    Missing
                  </Badge>
                )}
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-[#635BFF]" />
              Private Workspace Owner
            </CardTitle>
            <CardDescription>
              Public signups are disabled in NEXORA. Manage owner accounts in Supabase Authentication.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-[#F1F5F9] pb-3">
              <span className="text-[#64748B]">Authenticated Owner</span>
              <span className="font-medium text-[#111827]">
                {userEmail ?? "Not signed in"}
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-[#F1F5F9] pb-3">
              <span className="text-[#64748B]">Row Level Security (RLS)</span>
              <Badge variant="success">Enforced on 9 tables</Badge>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#64748B]">Public Registration</span>
              <Badge variant="secondary">Disabled</Badge>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="max-w-xl">
        <OwnerSecurityCard disabled={!configured || !userEmail} />
      </div>
    </div>
  );
}
