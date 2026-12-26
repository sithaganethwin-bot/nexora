import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockCreateClient, mockIsOwnerEmailAllowed, mockLogActivity, mockRevalidatePath } =
  vi.hoisted(() => ({
    mockCreateClient: vi.fn(),
    mockIsOwnerEmailAllowed: vi.fn(() => true),
    mockLogActivity: vi.fn(),
    mockRevalidatePath: vi.fn(),
  }));

vi.mock("@/lib/supabase/server", () => ({
  createClient: mockCreateClient,
}));

vi.mock("@/lib/supabase/config", () => ({
  isOwnerEmailAllowed: mockIsOwnerEmailAllowed,
}));

vi.mock("@/actions/activity", () => ({
  logActivity: mockLogActivity,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mockRevalidatePath,
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn(),
}));

import { signInAction, updateOwnerPasswordAction } from "@/actions/auth";

describe("Owner authentication & password rotation actions (zero-DB)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsOwnerEmailAllowed.mockReturnValue(true);
  });

  it("trims whitespace around email before authenticating in signInAction", async () => {
    const signInWithPassword = vi.fn().mockResolvedValue({
      data: { user: { id: "user-1", email: "owner@example.test" } },
      error: null,
    });
    mockCreateClient.mockResolvedValue({
      auth: { signInWithPassword },
    });

    const res = await signInAction({
      email: "  owner@example.test  ",
      password: "Password123!",
    });

    expect(res).toEqual({ ok: true });
    expect(signInWithPassword).toHaveBeenCalledWith({
      email: "owner@example.test",
      password: "Password123!",
    });
  });

  it("rejects short or mismatched passwords in updateOwnerPasswordAction before calling Supabase", async () => {
    const shortRes = await updateOwnerPasswordAction({
      newPassword: "short",
      confirmPassword: "short",
    });
    expect(shortRes.ok).toBe(false);

    const mismatchRes = await updateOwnerPasswordAction({
      newPassword: "StrongPassword123!",
      confirmPassword: "DifferentPassword123!",
    });
    expect(mismatchRes.ok).toBe(false);
    expect(mockCreateClient).not.toHaveBeenCalled();
  });

  it("updates owner password and logs audit event without logging the password", async () => {
    const updateUser = vi.fn().mockResolvedValue({ error: null });
    mockCreateClient.mockResolvedValue({
      auth: {
        getUser: vi.fn().mockResolvedValue({
          data: { user: { id: "user-1", email: "owner@example.test" } },
          error: null,
        }),
        updateUser,
      },
    });

    const res = await updateOwnerPasswordAction({
      newPassword: "SuperSecretNewPassword!99",
      confirmPassword: "SuperSecretNewPassword!99",
    });

    expect(res).toEqual({ ok: true });
    expect(updateUser).toHaveBeenCalledWith({
      password: "SuperSecretNewPassword!99",
    });
    expect(mockLogActivity).toHaveBeenCalledWith(
      expect.anything(),
      "user-1",
      expect.objectContaining({ action: "owner_password_updated" })
    );
    expect(JSON.stringify(mockLogActivity.mock.calls)).not.toContain(
      "SuperSecretNewPassword!99"
    );
  });
});
