"use client";

import * as React from "react";
import { KeyRound, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { updateOwnerPasswordAction } from "@/actions/auth";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function OwnerSecurityCard({ disabled }: { disabled?: boolean }) {
  const [newPassword, setNewPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saving || disabled) return;
    setSaving(true);
    try {
      const res = await updateOwnerPasswordAction({
        newPassword,
        confirmPassword,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Workspace owner password updated.");
      setNewPassword("");
      setConfirmPassword("");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-[#635BFF]" />
          Account Password Rotation
        </CardTitle>
        <CardDescription>
          Update your private Supabase Auth password directly from NEXORA.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="space-y-1.5">
            <Label htmlFor="owner-new-password">New Password</Label>
            <Input
              id="owner-new-password"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="At least 10 characters"
              disabled={disabled || saving}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="owner-confirm-password">Confirm New Password</Label>
            <Input
              id="owner-confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter new password"
              disabled={disabled || saving}
              required
            />
          </div>
          <Button type="submit" size="sm" disabled={disabled || saving}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Update Password
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
