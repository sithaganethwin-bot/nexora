import Link from "next/link";
import { ArrowRight, KeyRound, ShieldCheck, AlertTriangle } from "lucide-react";
import { fetchProviders } from "@/lib/data";
import { ADAPTER_OPTIONS } from "@/lib/providers/constants";
import { isLocalMockEnabled } from "@/lib/providers/http-client";
import { isEncryptionConfigured } from "@/lib/crypto";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ReadErrorState } from "@/components/ui/read-error-state";

export default async function ApiConfigurationPage() {
  const { providers, error } = await fetchProviders();
  const encryptionReady = isEncryptionConfigured();
  const mockEnabled = isLocalMockEnabled();

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-[-0.02em] text-[#111827]">
            API Configuration
          </h1>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Server-side adapter architecture, masked credential inventory, and security controls.
          </p>
        </div>
        <Button asChild size="sm">
          <Link href="/providers">
            Manage Provider Credentials
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </Button>
      </div>

      {mockEnabled ? (
        <div className="flex items-center gap-2.5 rounded-[10px] border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-xs text-[#92400E]">
          <AlertTriangle className="h-4 w-4 shrink-0 text-[#D97706]" />
          <span>
            <strong>Local Mock Adapter Mode Active:</strong>{" "}
            <code className="font-mono">NEXORA_ENABLE_MOCK_ADAPTERS=true</code> is enabled for local development. Mock responses are clearly labeled and disabled in production.
          </span>
        </div>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#16A34A]" />
              Credential Security Architecture
            </CardTitle>
            <CardDescription>
              How NEXORA protects external provider API secrets
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs text-[#475569]">
            <p>
              • API keys and secrets are encrypted server-side using{" "}
              <strong>AES-256-GCM</strong> before storage in PostgreSQL.
            </p>
            <p>
              • Client components only ever receive a masked hint (e.g.,{" "}
              <code className="font-mono">nx_l••••9f2a</code>).
            </p>
            <p>
              • All external HTTP calls execute inside Next.js Server Actions with 10s timeouts, 429 rate-limit detection, and Zod response validation.
            </p>
            <div className="pt-1">
              <Badge variant={encryptionReady ? "success" : "warning"}>
                {encryptionReady
                  ? "NEXORA_ENCRYPTION_KEY Configured"
                  : "NEXORA_ENCRYPTION_KEY Required in .env.local"}
              </Badge>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-[#635BFF]" />
              Modular Adapter Registry
            </CardTitle>
            <CardDescription>
              Located in <code className="font-mono">src/lib/providers/</code>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {ADAPTER_OPTIONS.map((adapter) => (
              <div
                key={adapter.value}
                className="rounded-[9px] border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-2"
              >
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-[#111827]">
                    {adapter.label}
                  </p>
                  <code className="font-mono text-[11px] text-[#635BFF]">
                    {adapter.value}
                  </code>
                </div>
                <p className="mt-0.5 text-[11px] text-[#64748B]">
                  {adapter.description}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Masked Credentials Inventory */}
      {error ? (
        <ReadErrorState
          title="Unable to load provider credential inventory"
          message={error}
        />
      ) : (
      <Card>
        <CardHeader>
          <CardTitle>Stored Credential Inventory (Masked)</CardTitle>
          <CardDescription>
            Full credentials are never displayed after saving. Rotate keys anytime in Providers.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Provider</TableHead>
                <TableHead>Adapter</TableHead>
                <TableHead>Base URL</TableHead>
                <TableHead>Auth Header</TableHead>
                <TableHead>API Key Hint</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {providers.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-8 text-center text-xs text-[#64748B]">
                    No providers configured yet.
                  </TableCell>
                </TableRow>
              ) : (
                providers.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-medium text-xs">{p.name}</TableCell>
                    <TableCell className="font-mono text-xs text-[#64748B]">
                      {p.adapter_type}
                    </TableCell>
                    <TableCell className="max-w-[200px] truncate font-mono text-xs text-[#475569]">
                      {p.api_base_url ?? "Not set"}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-[#64748B]">
                      {p.auth_header_name}
                    </TableCell>
                    <TableCell className="font-mono text-xs font-semibold text-[#111827]">
                      {p.api_key_hint ?? "Unconfigured"}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          p.connection_status === "connected"
                            ? "success"
                            : p.connection_status === "error"
                            ? "danger"
                            : "secondary"
                        }
                      >
                        {p.connection_status}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      )}
    </div>
  );
}
