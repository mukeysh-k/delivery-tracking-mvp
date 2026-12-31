"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { BrandBar, LoadingScreen, Spinner } from "@/components/ui";
import { getStore, isDemoMode } from "@/lib/store";
import { getSupabaseClient } from "@/lib/supabase";
import { isSafeWebhookUrl } from "@/lib/api";

interface ApiKeyInfo {
  id: string;
  name: string;
  key_prefix: string;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

interface IntegrationStatus {
  shop_name: string;
  plan: string;
  plan_expires_at: string | null;
  status: string;
  is_admin: boolean;
  api_enabled: boolean;
  keys: ApiKeyInfo[];
  webhook: { url: string; active: boolean; updated_at: string } | null;
  recent_webhooks: {
    event_type: string;
    delivery_id: string;
    status: string;
    attempts: number;
    last_status_code: number | null;
    created_at: string;
    delivered_at: string | null;
  }[];
}

const DOCS_URL =
  "https://github.com/mukeysh-k/delivery-tracking-mvp/blob/main/docs/API.md";

function CopyOnce({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="success" role="status">
      <strong>{label} — copy it now, it will not be shown again:</strong>
      <p style={{ wordBreak: "break-all", fontFamily: "monospace", margin: "8px 0" }}>
        {value}
      </p>
      <button
        type="button"
        className="btn btn-secondary btn-small"
        onClick={async () => {
          await navigator.clipboard.writeText(value).catch(() => {});
          setCopied(true);
        }}
      >
        {copied ? "Copied ✓" : "Copy"}
      </button>
      <p className="hint" style={{ marginTop: 8 }}>
        Keep it on your server only — never in website/browser or mobile-app
        code. Anyone with this key can create deliveries on your account.
      </p>
    </div>
  );
}

export default function IntegrationPage() {
  const [loading, setLoading] = useState(true);
  const [loggedIn, setLoggedIn] = useState(false);
  const [status, setStatus] = useState<IntegrationStatus | null>(null);
  const [setupPending, setSetupPending] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [newSecret, setNewSecret] = useState<string | null>(null);
  const [webhookUrl, setWebhookUrl] = useState("");

  const refresh = useCallback(async () => {
    const shop = await getStore().currentShop().catch(() => null);
    setLoggedIn(Boolean(shop));
    if (!shop) {
      setLoading(false);
      return;
    }
    const client = getSupabaseClient();
    if (!client) {
      setSetupPending(true);
      setLoading(false);
      return;
    }
    const { data, error: rpcError } = await client.rpc("get_integration_status");
    if (rpcError || !data) {
      // SQL migration not run yet (or transient): degrade gracefully.
      setSetupPending(true);
    } else {
      const s = data as IntegrationStatus;
      setStatus(s);
      setWebhookUrl(s.webhook?.url ?? "");
      setSetupPending(false);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await fn();
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  async function createKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("keyName") ?? "Default");
    await run(async () => {
      const client = getSupabaseClient();
      if (!client) throw new Error("Integration is not enabled yet.");
      const { data, error: rpcError } = await client.rpc("create_api_key", {
        p_name: name,
      });
      if (rpcError) throw new Error(friendly(rpcError.message));
      setNewKey((data as { api_key: string }).api_key);
    });
  }

  async function revokeKey(key: ApiKeyInfo) {
    if (!window.confirm(`Revoke key "${key.name}" (${key.key_prefix}…)? Apps using it will stop working immediately.`)) {
      return;
    }
    await run(async () => {
      const client = getSupabaseClient();
      if (!client) throw new Error("Integration is not enabled yet.");
      const { error: rpcError } = await client.rpc("revoke_api_key", {
        p_key_id: key.id,
      });
      if (rpcError) throw new Error(friendly(rpcError.message));
    });
  }

  async function saveWebhook(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const url = webhookUrl.trim();
    if (url && !isSafeWebhookUrl(url)) {
      setError(
        "Webhook URL must be a public https:// address (no localhost or private IPs).",
      );
      return;
    }
    await run(async () => {
      const client = getSupabaseClient();
      if (!client) throw new Error("Integration is not enabled yet.");
      const { data, error: rpcError } = await client.rpc("set_webhook", {
        p_url: url,
      });
      if (rpcError) throw new Error(friendly(rpcError.message));
      const secret = (data as { secret?: string }).secret;
      setNewSecret(secret ?? null);
    });
  }

  if (loading) return <LoadingScreen label="Loading integration…" />;

  return (
    <>
      <BrandBar />
      <p>
        <Link href="/" className="link-btn">
          ← Back to deliveries
        </Link>
      </p>
      <h1>🔌 API integration</h1>
      <p className="subtitle">
        Connect your website/app: order ready hote hi delivery automatic
        banegi, customer + rider link API se milega, aur status change par
        webhook aayega. Developer docs:{" "}
        <a href={DOCS_URL} target="_blank" rel="noreferrer">
          docs/API.md
        </a>
      </p>

      {!loggedIn ? (
        <section className="card empty">
          <h2>Login first</h2>
          <p>Shop account se login karo, phir ye page khulega.</p>
          <Link href="/" className="btn btn-primary">
            Go to shop login
          </Link>
        </section>
      ) : setupPending || isDemoMode ? (
        <section className="card empty">
          <h2>⏳ Integration setup pending</h2>
          <p>
            API integration server par abhi enable nahi hua hai. AayaKya admin
            ko ek one-time setup karna hai — uske baad ye page par API key
            bana sakte ho. Baaki app normal chal raha hai.
          </p>
        </section>
      ) : status ? (
        <>
          <div className={status.api_enabled ? "success" : "card"}>
            <strong>{status.shop_name}</strong> · {status.plan} plan
            {status.plan_expires_at
              ? ` · ${new Date(status.plan_expires_at).toLocaleDateString("en-IN")} tak`
              : ""}
            {status.api_enabled ? (
              <> · ✅ API enabled</>
            ) : (
              <>
                {" "}
                · API access ke liye <strong>API plan (₹1,499/month)</strong>{" "}
                chahiye. <Link href="/plans">Plans dekho →</Link>
              </>
            )}
          </div>

          {error && (
            <div className="error show" role="alert">
              {error}
            </div>
          )}
          {newKey && <CopyOnce label="Your new API key" value={newKey} />}
          {newSecret && (
            <CopyOnce label="Your webhook signing secret" value={newSecret} />
          )}

          <section className="card">
            <h2>API keys</h2>
            {status.keys.length === 0 ? (
              <p className="subtitle">Abhi koi key nahi hai.</p>
            ) : (
              status.keys.map((k) => (
                <div key={k.id} className="delivery-head" style={{ marginBottom: 10 }}>
                  <span>
                    <strong>{k.name}</strong>{" "}
                    <span style={{ fontFamily: "monospace" }}>{k.key_prefix}…</span>
                    <br />
                    <span className="hint">
                      {k.revoked_at
                        ? "Revoked"
                        : k.last_used_at
                          ? `Last used ${new Date(k.last_used_at).toLocaleString("en-IN")}`
                          : "Never used"}
                    </span>
                  </span>
                  {!k.revoked_at && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-small"
                      disabled={busy}
                      onClick={() => void revokeKey(k)}
                    >
                      Revoke
                    </button>
                  )}
                </div>
              ))
            )}
            <form noValidate onSubmit={createKey}>
              <label htmlFor="key-name">New key name</label>
              <input
                id="key-name"
                name="keyName"
                placeholder="e.g. Website server"
                maxLength={60}
              />
              <button
                className="btn btn-primary"
                type="submit"
                disabled={busy || !status.api_enabled}
                aria-busy={busy}
              >
                {busy ? (
                  <>
                    <Spinner /> Working…
                  </>
                ) : (
                  "Create API key"
                )}
              </button>
            </form>
          </section>

          <section className="card">
            <h2>Webhook</h2>
            <p className="subtitle">
              Status change (created, rider started, delivered, cancelled…)
              par hum aapke server ko signed POST bhejenge. Server down ho to
              automatic retry hoga — event miss nahi hoga.
            </p>
            <form noValidate onSubmit={saveWebhook}>
              <label htmlFor="webhook-url">Webhook URL (https)</label>
              <input
                id="webhook-url"
                name="webhookUrl"
                type="url"
                placeholder="https://your-site.com/aayakya/webhook"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
              />
              <p className="hint">
                Save karne par naya signing secret milega (ek hi baar dikhega).
                URL khaali karke save karne se webhook band ho jayega.
              </p>
              <button
                className="btn btn-primary"
                type="submit"
                disabled={busy || !status.api_enabled}
                aria-busy={busy}
              >
                {busy ? (
                  <>
                    <Spinner /> Working…
                  </>
                ) : (
                  "Save webhook"
                )}
              </button>
            </form>
            {status.recent_webhooks.length > 0 && (
              <>
                <h3 style={{ marginTop: 16 }}>Recent webhook deliveries</h3>
                {status.recent_webhooks.map((w, i) => (
                  <p key={i} className="detail">
                    {w.event_type} · {w.delivery_id} · <strong>{w.status}</strong>
                    {w.attempts > 1 ? ` · ${w.attempts} attempts` : ""}
                    {w.last_status_code ? ` · HTTP ${w.last_status_code}` : ""}
                  </p>
                ))}
              </>
            )}
          </section>
        </>
      ) : null}
    </>
  );
}

function friendly(message: string): string {
  if (message.includes("API_PLAN_REQUIRED")) {
    return "API plan active nahi hai. Pehle API plan lo, phir key banegi.";
  }
  if (message.includes("API_KEY_LIMIT")) {
    return "10 active keys ki limit ho gayi hai. Purani key revoke karo.";
  }
  if (message.includes("API_BAD_WEBHOOK_URL")) {
    return "Webhook URL public https:// hona chahiye (localhost/private IP nahi chalega).";
  }
  return message;
}
