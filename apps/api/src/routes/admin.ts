import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import { applySmtpSettings, emailEnabled, sendEmail } from "../email";
import type { AppEnv } from "../env";

export const ADMIN_EMAIL = "xiaoxinqwqovo@gmail.com";

export const isAdminEmail = (email: string | null | undefined) =>
  typeof email === "string" && email.trim().toLowerCase() === ADMIN_EMAIL;

const updateUserSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  emailVerified: z.boolean().optional(),
});

const systemSettingsSchema = z.object({
  smtpHost: z.string().trim().max(255).nullable().optional(),
  smtpPort: z.number().int().min(1).max(65535).nullable().optional(),
  smtpSecure: z.boolean().optional(),
  smtpUser: z.string().trim().max(255).nullable().optional(),
  smtpPass: z.string().max(512).optional(),
  clearSmtpPass: z.boolean().optional(),
  emailFrom: z.string().trim().max(255).nullable().optional(),
});

const workspaceSettingsSchema = z.object({
  alertLogRetentionDays: z.number().int().min(1).max(365).optional(),
  checkRetentionDays: z.number().int().min(1).max(365).optional(),
  monthlyReport: z.boolean().optional(),
});

const testSmtpSchema = z.object({
  to: z.string().trim().email(),
});

export const admin = new Hono<AppEnv>()
  .use("*", async (c, next) => {
    if (c.get("workspaceGrant") !== null) return c.json({ error: "Admin access requires a signed-in session" }, 403);
    const user = await c.get("repo").userProfile(c.get("userId"));
    if (!isAdminEmail(user?.email)) return c.json({ error: "Forbidden" }, 403);
    await next();
  })
  .get("/users", async (c) => {
    return c.json({ users: await c.get("repo").listAllUsers() });
  })
  .patch("/users/:id", zValidator("json", updateUserSchema), async (c) => {
    const updated = await c.get("repo").adminUpdateUser(c.req.param("id"), c.req.valid("json"));
    return updated ? c.json(updated) : c.json({ error: "User not found" }, 404);
  })
  .delete("/users/:id", async (c) => {
    const id = c.req.param("id");
    if (id === c.get("userId")) return c.json({ error: "Cannot delete your own admin account" }, 400);
    const deleted = await c.get("repo").adminDeleteUser(id);
    return deleted ? c.json({ ok: true }) : c.json({ error: "User not found" }, 404);
  })
  .get("/settings", async (c) => {
    const repo = c.get("repo");
    const [sys, workspaces] = await Promise.all([repo.getSystemSettings(), repo.adminListWorkspaces()]);
    return c.json({
      smtp: {
        smtpHost: sys.smtpHost,
        smtpPort: sys.smtpPort,
        smtpSecure: sys.smtpSecure,
        smtpUser: sys.smtpUser,
        smtpPassSet: !!sys.smtpPass,
        emailFrom: sys.emailFrom,
      },
      emailEnabled: emailEnabled(),
      workspaces,
    });
  })
  .put("/settings", zValidator("json", systemSettingsSchema), async (c) => {
    const body = c.req.valid("json");
    const saved = await c.get("repo").saveSystemSettings({
      smtpHost: body.smtpHost === undefined ? undefined : body.smtpHost || null,
      smtpPort: body.smtpPort === undefined ? undefined : body.smtpPort,
      smtpSecure: body.smtpSecure,
      smtpUser: body.smtpUser === undefined ? undefined : body.smtpUser || null,
      smtpPass: body.clearSmtpPass ? null : body.smtpPass ? body.smtpPass : undefined,
      emailFrom: body.emailFrom === undefined ? undefined : body.emailFrom || null,
    });
    const status = await applySmtpSettings({
      host: saved.smtpHost,
      port: saved.smtpPort,
      secure: saved.smtpSecure,
      user: saved.smtpUser,
      pass: saved.smtpPass,
      from: saved.emailFrom,
    });
    return c.json({
      smtp: {
        smtpHost: saved.smtpHost,
        smtpPort: saved.smtpPort,
        smtpSecure: saved.smtpSecure,
        smtpUser: saved.smtpUser,
        smtpPassSet: !!saved.smtpPass,
        emailFrom: saved.emailFrom,
      },
      emailEnabled: emailEnabled(),
      ...status,
    });
  })
  .patch("/workspaces/:id/settings", zValidator("json", workspaceSettingsSchema), async (c) => {
    const updated = await c.get("repo").saveSettings(c.req.param("id"), c.req.valid("json"));
    return c.json(updated);
  })
  .post("/smtp/test", zValidator("json", testSmtpSchema), async (c) => {
    if (!emailEnabled()) return c.json({ error: "SMTP or email sender is not configured" }, 400);
    const { to } = c.req.valid("json");
    try {
      await sendEmail({
        to,
        subject: "OpenUptime SMTP Test",
        text: "This is a test email from your OpenUptime admin console.",
        html: "<p>This is a test email from your <strong>OpenUptime</strong> admin console.</p>",
      });
      return c.json({ ok: true });
    } catch (e) {
      return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
    }
  });
