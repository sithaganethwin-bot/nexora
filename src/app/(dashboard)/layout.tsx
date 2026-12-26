import * as React from "react";
import { AppShell } from "@/components/layout/app-shell";
import { fetchActivityLogs, getWorkspaceContext } from "@/lib/data";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [{ configured, userEmail }, { logs }] = await Promise.all([
    getWorkspaceContext(),
    fetchActivityLogs(5),
  ]);

  return (
    <AppShell
      userEmail={userEmail}
      supabaseConfigured={configured}
      recentNotifications={logs}
    >
      {children}
    </AppShell>
  );
}
