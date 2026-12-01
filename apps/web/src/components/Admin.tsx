import { useEffect, useState } from "react";
import { api, type AdminUser, type AdminWorkspace, type SystemSmtpSettings } from "../lib/api";
import { t } from "../lib/i18n";
import { fmtDateTime } from "../lib/time";
import { useBusy } from "../lib/use-busy";

export default function Admin() {
  const [tab, setTab] = useState<"users" | "settings">("users");
  const [forbidden, setForbidden] = useState(false);
  const [err, setErr] = useState("");
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [userBusy, runUser] = useBusy();

  const [smtp, setSmtp] = useState<SystemSmtpSettings>({
    smtpHost: "",
    smtpPort: 587,
    smtpSecure: false,
    smtpUser: "",
    smtpPassSet: false,
    emailFrom: "",
  });
  const [smtpPass, setSmtpPass] = useState("");
  const [clearPass, setClearPass] = useState(false);
  const [mailOn, setMailOn] = useState(false);
  const [smtpMsg, setSmtpMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [smtpBusy, runSmtp] = useBusy();

  const [testTo, setTestTo] = useState("xiaoxinqwqovo@gmail.com");
  const [testMsg, setTestMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [testBusy, runTest] = useBusy();

  const [workspaces, setWorkspaces] = useState<AdminWorkspace[]>([]);
  const [wsSaved, setWsSaved] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api.adminUsers(), api.adminSettings()])
      .then(([u, s]) => {
        setUsers(u.users);
        setSmtp({
          smtpHost: s.smtp.smtpHost ?? "",
          smtpPort: s.smtp.smtpPort ?? 587,
          smtpSecure: s.smtp.smtpSecure,
          smtpUser: s.smtp.smtpUser ?? "",
          smtpPassSet: s.smtp.smtpPassSet,
          emailFrom: s.smtp.emailFrom ?? "",
        });
        setMailOn(s.emailEnabled);
        setWorkspaces(s.workspaces);
      })
      .catch((e: Error & { status?: number }) => {
        if (e.status === 403) setForbidden(true);
        else setErr(e.message);
      });
  }, []);

  if (forbidden) {
    return (
      <div className="card sect" style={{ maxWidth: 520 }}>
        <h2>{t("Admin")}</h2>
        <p className="muted">{t("You do not have permission to access the admin console.")}</p>
      </div>
    );
  }

  async function saveUser(u: AdminUser, patch: { name?: string; emailVerified?: boolean }) {
    setErr("");
    await runUser(async () => {
      try {
        const updated = await api.adminUpdateUser(u.id, patch);
        setUsers((xs) => xs && xs.map((x) => (x.id === u.id ? updated : x)));
        setEditingId(null);
      } catch (e) {
        setErr((e as Error).message);
      }
    });
  }

  async function removeUser(u: AdminUser) {
    if (!confirm(t("Delete user {email}? This removes their account and sessions.").replace("{email}", u.email))) return;
    setErr("");
    await runUser(async () => {
      try {
        await api.adminDeleteUser(u.id);
        setUsers((xs) => xs && xs.filter((x) => x.id !== u.id));
      } catch (e) {
        setErr((e as Error).message);
      }
    });
  }

  async function saveSmtp(e: React.SyntheticEvent) {
    e.preventDefault();
    setSmtpMsg(null);
    await runSmtp(async () => {
      try {
        const res = await api.adminSaveSettings({
          smtpHost: smtp.smtpHost?.trim() || null,
          smtpPort: smtp.smtpPort ? Number(smtp.smtpPort) : null,
          smtpSecure: smtp.smtpSecure,
          smtpUser: smtp.smtpUser?.trim() || null,
          ...(clearPass ? { clearSmtpPass: true } : smtpPass ? { smtpPass } : {}),
          emailFrom: smtp.emailFrom?.trim() || null,
        });
        setSmtp({
          smtpHost: res.smtp.smtpHost ?? "",
          smtpPort: res.smtp.smtpPort ?? 587,
          smtpSecure: res.smtp.smtpSecure,
          smtpUser: res.smtp.smtpUser ?? "",
          smtpPassSet: res.smtp.smtpPassSet,
          emailFrom: res.smtp.emailFrom ?? "",
        });
        setSmtpPass("");
        setClearPass(false);
        setMailOn(res.emailEnabled);
        if (res.verified === false && res.verifyError) {
          setSmtpMsg({ ok: false, text: `${t("Saved, but SMTP verification failed")}: ${res.verifyError}` });
        } else if (res.verified) {
          setSmtpMsg({ ok: true, text: t("SMTP settings saved and connection verified.") });
        } else {
          setSmtpMsg({ ok: true, text: t("SMTP settings saved.") });
        }
      } catch (x) {
        setSmtpMsg({ ok: false, text: (x as Error).message });
      }
    });
  }

  async function sendTest(e: React.SyntheticEvent) {
    e.preventDefault();
    setTestMsg(null);
    await runTest(async () => {
      try {
        await api.adminTestSmtp(testTo);
        setTestMsg({ ok: true, text: t("Test email sent.") });
      } catch (x) {
        setTestMsg({ ok: false, text: (x as Error).message });
      }
    });
  }

  async function saveWorkspace(w: AdminWorkspace) {
    setErr("");
    try {
      const updated = await api.adminUpdateWorkspaceSettings(w.id, {
        alertLogRetentionDays: w.alertLogRetentionDays,
        checkRetentionDays: w.checkRetentionDays,
        monthlyReport: w.monthlyReport,
      });
      setWorkspaces((xs) => xs.map((x) => (x.id === w.id ? { ...x, ...updated } : x)));
      setWsSaved(w.id);
      setTimeout(() => setWsSaved((cur) => (cur === w.id ? null : cur)), 1500);
    } catch (x) {
      setErr((x as Error).message);
    }
  }

  return (
    <>
      <div className="ph">
        <div>
          <h1>{t("Admin")}</h1>
          <p className="muted">{t("Manage all users, workspace settings, and SMTP email delivery.")}</p>
        </div>
        <div className="seg">
          <i className={tab === "users" ? "on" : ""} onClick={() => setTab("users")}>{t("Users")}{users ? ` (${users.length})` : ""}</i>
          <i className={tab === "settings" ? "on" : ""} onClick={() => setTab("settings")}>{t("Settings & SMTP")}</i>
        </div>
      </div>

      {err && <p className="err" style={{ marginBottom: 14 }}>{err}</p>}

      {tab === "users" && (
        <div className="card sect">
          <h3>{t("All users")}</h3>
          {!users ? (
            <p className="muted">{t("Loading…")}</p>
          ) : users.length === 0 ? (
            <p className="muted">{t("No users found.")}</p>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table className="tbl" style={{ width: "100%" }}>
                <thead>
                  <tr>
                    <th>{t("Name")}</th>
                    <th>{t("Email")}</th>
                    <th>{t("Status")}</th>
                    <th>{t("Workspaces")}</th>
                    <th>{t("Created")}</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => {
                    const isSelfAdmin = u.email.toLowerCase() === "xiaoxinqwqovo@gmail.com";
                    return (
                      <tr key={u.id}>
                        <td>
                          {editingId === u.id ? (
                            <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
                              <input className="in" style={{ maxWidth: 160 }} value={editName} onChange={(e) => setEditName(e.target.value)} />
                              <button type="button" className="btn sm primary" disabled={userBusy || !editName.trim()} onClick={() => saveUser(u, { name: editName.trim() })}>{t("Save")}</button>
                              <button type="button" className="btn sm" onClick={() => setEditingId(null)}>{t("Cancel")}</button>
                            </span>
                          ) : (
                            <span>
                              {u.name}{" "}
                              {isSelfAdmin && <span className="chip">{t("Admin")}</span>}
                            </span>
                          )}
                        </td>
                        <td className="mono">{u.email}</td>
                        <td>
                          <button
                            type="button"
                            className={`pill ${u.emailVerified ? "up" : "unknown"}`}
                            style={{ cursor: "pointer", border: 0 }}
                            disabled={userBusy}
                            title={t("Click to toggle email verification")}
                            onClick={() => saveUser(u, { emailVerified: !u.emailVerified })}
                          >
                            {u.emailVerified ? t("Verified") : t("Unverified")}
                          </button>
                        </td>
                        <td className="mono">{u.workspaces}</td>
                        <td className="mono muted">{fmtDateTime(u.createdAt)}</td>
                        <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                          {editingId !== u.id && (
                            <button type="button" className="btn sm" style={{ marginRight: 6 }} onClick={() => { setEditingId(u.id); setEditName(u.name); }}>
                              {t("Edit")}
                            </button>
                          )}
                          {!isSelfAdmin && (
                            <button type="button" className="btn sm danger" disabled={userBusy} onClick={() => removeUser(u)}>
                              {t("Delete")}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === "settings" && (
        <div className="set-wrap">
          <form className="card sect" onSubmit={saveSmtp}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <h3>{t("SMTP email")}</h3>
              <span className={`pill ${mailOn ? "up" : "unknown"}`}>{mailOn ? t("Enabled") : t("Not configured")}</span>
            </div>
            <p className="muted">{t("Configure an SMTP server to send verification, password reset, alert and status page emails.")}</p>
            <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 12 }}>
              <label className="fld">
                {t("SMTP host")}
                <input className="in mono" placeholder="smtp.example.com" value={smtp.smtpHost ?? ""} onChange={(e) => setSmtp({ ...smtp, smtpHost: e.target.value })} />
              </label>
              <label className="fld">
                {t("SMTP port")}
                <input className="in mono" type="number" min={1} max={65535} placeholder="587" value={smtp.smtpPort ?? ""} onChange={(e) => setSmtp({ ...smtp, smtpPort: e.target.value ? Number(e.target.value) : null })} />
              </label>
            </div>
            <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input type="checkbox" checked={smtp.smtpSecure} onChange={(e) => setSmtp({ ...smtp, smtpSecure: e.target.checked })} />
              {t("Use implicit TLS / SSL (usually port 465)")}
            </label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <label className="fld">
                {t("SMTP username")}
                <input className="in mono" placeholder="user@example.com" value={smtp.smtpUser ?? ""} onChange={(e) => setSmtp({ ...smtp, smtpUser: e.target.value })} />
              </label>
              <label className="fld">
                {t("SMTP password")}
                <input
                  className="in mono"
                  type="password"
                  placeholder={smtp.smtpPassSet && !clearPass ? t("Saved (leave blank to keep)") : ""}
                  value={smtpPass}
                  onChange={(e) => { setSmtpPass(e.target.value); setClearPass(false); }}
                />
              </label>
            </div>
            {smtp.smtpPassSet && (
              <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <input type="checkbox" checked={clearPass} onChange={(e) => { setClearPass(e.target.checked); if (e.target.checked) setSmtpPass(""); }} />
                {t("Clear saved SMTP password")}
              </label>
            )}
            <label className="fld">
              {t("Sender address (From)")}
              <input className="in mono" type="email" placeholder="alerts@example.com" value={smtp.emailFrom ?? ""} onChange={(e) => setSmtp({ ...smtp, emailFrom: e.target.value })} />
            </label>
            {smtpMsg && <p className={smtpMsg.ok ? "pill up" : "err"}>{smtpMsg.text}</p>}
            <div>
              <button className="btn primary" disabled={smtpBusy}>{smtpBusy ? t("Saving…") : t("Save SMTP settings")}</button>
            </div>
          </form>

          <form className="card sect" onSubmit={sendTest}>
            <h3>{t("Send test email")}</h3>
            <p className="muted">{t("Verify your SMTP settings by sending a test message.")}</p>
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <input className="in mono" style={{ flex: "1 1 240px" }} type="email" required value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="you@example.com" />
              <button className="btn" disabled={testBusy || !mailOn}>{testBusy ? t("Sending…") : t("Send test email")}</button>
            </div>
            {testMsg && <p className={testMsg.ok ? "pill up" : "err"}>{testMsg.text}</p>}
          </form>

          <div className="card sect">
            <h3>{t("Workspace settings")}</h3>
            <p className="muted">{t("Manage retention and monthly report preferences across all workspaces.")}</p>
            {workspaces.length === 0 ? (
              <p className="muted">{t("No workspaces found.")}</p>
            ) : (
              <div style={{ display: "grid", gap: 12 }}>
                {workspaces.map((w) => (
                  <div key={w.id} style={{ display: "grid", gridTemplateColumns: "minmax(140px,1.2fr) repeat(2, 120px) auto auto", gap: 10, alignItems: "end", paddingTop: 10, borderTop: "1px solid var(--line)" }}>
                    <div>
                      <b>{w.name}</b>
                      <div className="muted" style={{ fontSize: 12 }}>{w.members} {t("members")} · {w.monitors} {t("monitors")}</div>
                    </div>
                    <label className="fld" style={{ margin: 0 }}>
                      <small>{t("Alert log (days)")}</small>
                      <input
                        className="in mono"
                        type="number"
                        min={1}
                        max={365}
                        value={w.alertLogRetentionDays}
                        onChange={(e) => setWorkspaces((xs) => xs.map((x) => (x.id === w.id ? { ...x, alertLogRetentionDays: Number(e.target.value) } : x)))}
                      />
                    </label>
                    <label className="fld" style={{ margin: 0 }}>
                      <small>{t("Checks (days)")}</small>
                      <input
                        className="in mono"
                        type="number"
                        min={1}
                        max={365}
                        value={w.checkRetentionDays}
                        onChange={(e) => setWorkspaces((xs) => xs.map((x) => (x.id === w.id ? { ...x, checkRetentionDays: Number(e.target.value) } : x)))}
                      />
                    </label>
                    <label style={{ display: "flex", gap: 6, alignItems: "center", paddingBottom: 8 }}>
                      <input
                        type="checkbox"
                        checked={w.monthlyReport}
                        onChange={(e) => setWorkspaces((xs) => xs.map((x) => (x.id === w.id ? { ...x, monthlyReport: e.target.checked } : x)))}
                      />
                      <small>{t("Monthly report")}</small>
                    </label>
                    <button type="button" className="btn sm primary" onClick={() => saveWorkspace(w)}>
                      {wsSaved === w.id ? t("Saved ✓") : t("Save")}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
