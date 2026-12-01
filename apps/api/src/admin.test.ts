import { Hono } from "hono";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AppEnv } from "./env";
import { ADMIN_EMAIL, admin, isAdminEmail } from "./routes/admin";
import { configureEmail, setMailTransport, setSmtpApplier } from "./email";

function makeApp(userEmail: string, workspaceGrant: "all" | null = null) {
  const app = new Hono<AppEnv>();
  const users = [
    { id: "u-admin", name: "Admin", email: ADMIN_EMAIL, emailVerified: true, twoFactorEnabled: false, locale: "zh-CN", createdAt: new Date(), workspaces: 1 },
    { id: "u-1", name: "Alice", email: "alice@example.com", emailVerified: false, twoFactorEnabled: false, locale: "en", createdAt: new Date(), workspaces: 1 },
  ];
  let sys = { smtpHost: null as string | null, smtpPort: null as number | null, smtpSecure: false, smtpUser: null as string | null, smtpPass: null as string | null, emailFrom: null as string | null };
  const repo = {
    userProfile: async (id: string) => users.find((u) => u.id === id) ?? { name: "User", email: userEmail, emailVerified: true, twoFactorEnabled: false, locale: "en" },
    listAllUsers: async () => users,
    adminUpdateUser: async (id: string, patch: { name?: string; emailVerified?: boolean }) => {
      const u = users.find((x) => x.id === id);
      if (!u) return null;
      Object.assign(u, patch);
      return u;
    },
    adminDeleteUser: async (id: string) => users.some((u) => u.id === id),
    getSystemSettings: async () => sys,
    saveSystemSettings: async (patch: Partial<typeof sys>) => {
      sys = { ...sys, ...patch };
      return sys;
    },
    adminListWorkspaces: async () => [],
    saveSettings: async (_orgId: string, patch: Record<string, unknown>) => ({ alertLogRetentionDays: 30, checkRetentionDays: 90, monthlyReport: false, ...patch }),
  };
  app.use("*", async (c, next) => {
    c.set("userId", userEmail === ADMIN_EMAIL ? "u-admin" : "u-1");
    c.set("orgId", "org-1");
    c.set("workspaceGrant", workspaceGrant);
    c.set("repo", repo as never);
    await next();
  });
  app.route("/admin", admin);
  return app;
}

describe("admin routes", () => {
  afterEach(() => {
    setMailTransport(undefined);
    setSmtpApplier(undefined);
    configureEmail({} as never);
  });

  it("matches only the configured admin email", () => {
    expect(isAdminEmail("xiaoxinqwqovo@gmail.com")).toBe(true);
    expect(isAdminEmail("XiaoXinQwQOvO@gmail.com")).toBe(true);
    expect(isAdminEmail("other@gmail.com")).toBe(false);
    expect(isAdminEmail(null)).toBe(false);
  });

  it("forbids non-admin users and API-key grants", async () => {
    const nonAdmin = makeApp("alice@example.com");
    expect((await nonAdmin.request("/admin/users")).status).toBe(403);
    expect((await nonAdmin.request("/admin/settings")).status).toBe(403);

    const apiKey = makeApp(ADMIN_EMAIL, "all");
    expect((await apiKey.request("/admin/users")).status).toBe(403);
  });

  it("allows admin to list, update and delete other users, but not self", async () => {
    const app = makeApp(ADMIN_EMAIL);
    const listRes = await app.request("/admin/users");
    expect(listRes.status).toBe(200);
    expect((await listRes.json() as any).users).toHaveLength(2);

    const patchRes = await app.request("/admin/users/u-1", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Alice Updated", emailVerified: true }),
    });
    expect(patchRes.status).toBe(200);
    expect(await patchRes.json()).toMatchObject({ name: "Alice Updated", emailVerified: true });

    expect((await app.request("/admin/users/u-admin", { method: "DELETE" })).status).toBe(400);
    expect((await app.request("/admin/users/u-1", { method: "DELETE" })).status).toBe(200);
  });

  it("saves SMTP settings, applies them at runtime and sends a test email", async () => {
    const sent: any[] = [];
    setSmtpApplier(async (s) => {
      if (s.host && s.from) setMailTransport(async (m) => void sent.push(m));
      return { verified: true };
    });
    const app = makeApp(ADMIN_EMAIL);
    const saveRes = await app.request("/admin/settings", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        smtpHost: "smtp.example.com",
        smtpPort: 587,
        smtpSecure: false,
        smtpUser: "mailer",
        smtpPass: "secret",
        emailFrom: "alerts@example.com",
      }),
    });
    expect(saveRes.status).toBe(200);
    const saved = await saveRes.json() as any;
    expect(saved).toMatchObject({
      emailEnabled: true,
      verified: true,
      smtp: { smtpHost: "smtp.example.com", smtpPort: 587, smtpPassSet: true, emailFrom: "alerts@example.com" },
    });
    expect(saved.smtp).not.toHaveProperty("smtpPass");

    const testRes = await app.request("/admin/smtp/test", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ to: "xiaoxinqwqovo@gmail.com" }),
    });
    expect(testRes.status).toBe(200);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ from: "alerts@example.com", to: "xiaoxinqwqovo@gmail.com", subject: "OpenUptime SMTP Test" });
  });
});
