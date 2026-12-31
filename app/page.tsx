"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { BrandBar, DeliveryCard, Spinner, useToast, LoadingScreen } from "@/components/ui";
import MarketingHome from "@/components/Marketing";
import { getStore, isDemoMode } from "@/lib/store";
import { todaySummary } from "@/lib/insights";
import { InstallAppButton } from "@/components/Pwa";
import { planUsage } from "@/lib/plans";
import type { Delivery, Shop } from "@/lib/types";

export default function HomePage() {
  const [shop, setShop] = useState<Shop | null>(null);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [loading, setLoading] = useState(true);
  const [justCreated, setJustCreated] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const { toast, node: toastNode } = useToast();

  async function refresh() {
    const store = getStore();
    const current = await store.currentShop();
    setShop(current);
    setDeliveries(current ? await store.listDeliveries(current.id) : []);
    if (current && !isAdmin) {
      store.adminOverview().then((o) => setIsAdmin(Boolean(o))).catch(() => {});
    }
    setLoading(false);
  }

  useEffect(() => {
    const created = sessionStorage.getItem("dtmvp_just_created");
    if (created) {
      setJustCreated(created);
      sessionStorage.removeItem("dtmvp_just_created");
    }
    void refresh();
    const t = setInterval(() => void refresh(), 10_000);
    return () => clearInterval(t);
  }, []);

  // Logged-out visitors (and search engines) get the marketing site right
  // away, including in server-rendered HTML. A saved session means a shop
  // is probably logged in, so keep the loading screen for them instead of
  // flashing the marketing page before their dashboard.
  const hasSavedSession =
    typeof window !== "undefined" &&
    Object.keys(window.localStorage).some(
      (k) => k.includes("auth-token") || k === "dtmvp_demo_session_v1",
    );
  if (loading && hasSavedSession) return <LoadingScreen />;
  if (!shop) return <MarketingHome authSection={<AuthPage onDone={refresh} />} />;

  return (
    <>
      <BrandBar />
      <div className="topbar">
        <div>
          <p className="shop-name">{shop.name}</p>
          <p className="shop-mobile">Shop mobile: {shop.mobile}</p>
        </div>
        <button
          type="button"
          className="link-btn"
          onClick={async () => {
            await getStore().logOut();
            await refresh();
          }}
        >
          Log out
        </button>
      </div>

      {isAdmin ? (
        <>
          <Link className="btn btn-primary" href="/admin">
            👑 Super admin — all clients
          </Link>
          <p className="subtitle" style={{ marginTop: 12 }}>
            You are logged in as super admin. Client shops create deliveries
            from their own accounts.
          </p>
        </>
      ) : shop.status === "pending" ? (
        <div className="card empty">
          <h2>⏳ Approval pending</h2>
          <p>
            Your account is created. You can create deliveries once our
            team approves it — usually within a few hours. Refresh this
            page to check.
          </p>
        </div>
      ) : shop.status === "rejected" ? (
        <div className="card empty">
          <h2>Account not approved</h2>
          <p>
            This account was not approved. If you think this is a mistake,
            talk to the AayaKya team on WhatsApp.
          </p>
        </div>
      ) : (
        <Link className="btn btn-primary" href="/new">
          + Create delivery
        </Link>
      )}

      {!isAdmin && (() => {
        const u = planUsage(shop.plan, shop.planExpiresAt, deliveries);
        return (
          <div className="plan-usage">
            <span>
              {u.plan.emoji} <strong>{u.plan.name} plan</strong> · today {u.usedToday}
              {u.plan.dailyLimit === null ? " delivery" : `/${u.plan.dailyLimit} delivery`}
              {u.atLimit ? " · daily limit reached" : ""}
            </span>
            <span>
              <Link href="/integration" className="link-btn">🔌 Integration</Link>{" "}
              <Link href="/docs" className="link-btn">API Docs</Link>{" "}
              <Link href="/plans" className="link-btn">Plans →</Link>
            </span>
          </div>
        );
      })()}
      <InstallAppButton />

      {!isAdmin && deliveries.length > 0 && (() => {
        const t = todaySummary(deliveries);
        return (
          <div className="today-summary" aria-label="Today summary">
            <div className="today-stat"><span className="today-stat-value">{t.total}</span><span className="today-stat-label">TODAY</span></div>
            <div className="today-stat"><span className="today-stat-value">{t.delivered}</span><span className="today-stat-label">DELIVERED</span></div>
            <div className="today-stat"><span className="today-stat-value">{t.active}</span><span className="today-stat-label">ACTIVE</span></div>
            <div className="today-stat"><span className="today-stat-value">{t.avgMinutes === null ? "—" : `${t.avgMinutes}m`}</span><span className="today-stat-label">AVG TIME</span></div>
          </div>
        );
      })()}

      <p className="subtitle" style={{ marginTop: 20 }}>
        {deliveries.length
          ? `${deliveries.length} ${deliveries.length === 1 ? "delivery" : "deliveries"}, newest first`
          : "No deliveries yet"}
      </p>

      {justCreated && (
        <div className="success">
          Delivery <strong>{justCreated}</strong> created ✓ Send the customer
          link and rider link below on WhatsApp.
        </div>
      )}

      {deliveries.length ? (
        <>
          {deliveries
            .filter((d) => d.status !== "Delivered" && d.status !== "Cancelled")
            .map((d) => (
              <DeliveryCard key={d.id} delivery={d} shop={shop} toast={toast} />
            ))}
          {deliveries.some(
            (d) => d.status === "Delivered" || d.status === "Cancelled",
          ) && (
            <>
              <p className="subtitle" style={{ marginTop: 24 }}>
                History
              </p>
              {deliveries
                .filter((d) => d.status === "Delivered" || d.status === "Cancelled")
                .map((d) => (
                  <DeliveryCard key={d.id} delivery={d} shop={shop} toast={toast} />
                ))}
            </>
          )}
        </>
      ) : (
        <div className="card empty">
          Tap <strong>Create delivery</strong> to make your first customer and
          rider links.
        </div>
      )}

      {isDemoMode && (
        <p className="footer-note">
          Demo mode: links open on this device only, until Supabase is connected.
        </p>
      )}
      {toastNode}
    </>
  );
}

function AuthPage({ onDone }: { onDone: () => Promise<void> }) {
  const [error, setError] = useState("");
  const [pending, setPending] = useState<"register" | "login" | null>(null);

  async function handle(
    event: FormEvent<HTMLFormElement>,
    kind: "register" | "login",
    action: (data: FormData) => Promise<unknown>,
  ) {
    event.preventDefault();
    if (pending) return;
    setError("");
    setPending(kind);
    try {
      await action(new FormData(event.currentTarget));
      await onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setPending(null);
    }
  }

  return (
    <>
      <section className="card">
        <h2>Create your shop account</h2>
        <form
          noValidate
          onSubmit={(e) =>
            handle(e, "register", (data) =>
              getStore().signUpShop(
                String(data.get("shopName") ?? ""),
                String(data.get("mobile") ?? ""),
                String(data.get("password") ?? ""),
              ),
            )
          }
        >
          <label htmlFor="shop-name">Shop name</label>
          <input
            id="shop-name"
            name="shopName"
            autoComplete="organization"
            placeholder="e.g. Sharma Kirana Store"
            required
          />
          <label htmlFor="shop-mobile">Mobile number</label>
          <input
            id="shop-mobile"
            name="mobile"
            inputMode="numeric"
            autoComplete="tel"
            placeholder="10-digit mobile"
            required
          />
          <label htmlFor="shop-password">Password</label>
          <input
            id="shop-password"
            name="password"
            type="password"
            autoComplete="new-password"
            placeholder="At least 6 characters"
            required
          />
          <button
            className="btn btn-primary"
            type="submit"
            disabled={pending !== null}
            aria-busy={pending === "register"}
          >
            {pending === "register" ? (
              <>
                <Spinner /> Creating account…
              </>
            ) : (
              "Create shop account"
            )}
          </button>
        </form>

        <div className="divider">already have a shop?</div>

        <form
          noValidate
          onSubmit={(e) =>
            handle(e, "login", (data) =>
              getStore().logInShop(
                String(data.get("mobile") ?? ""),
                String(data.get("password") ?? ""),
              ),
            )
          }
        >
          <label htmlFor="login-mobile">Mobile number</label>
          <input
            id="login-mobile"
            name="mobile"
            inputMode="numeric"
            autoComplete="tel"
            placeholder="10-digit mobile"
            required
          />
          <label htmlFor="login-password">Password</label>
          <input
            id="login-password"
            name="password"
            type="password"
            autoComplete="current-password"
            placeholder="Your password"
            required
          />
          <button
            className="btn btn-secondary"
            type="submit"
            disabled={pending !== null}
            aria-busy={pending === "login"}
          >
            {pending === "login" ? (
              <>
                <Spinner /> Logging in…
              </>
            ) : (
              "Log in"
            )}
          </button>
        </form>

        {error && (
          <div className="error show" role="alert">
            {error}
          </div>
        )}
      </section>
      {isDemoMode && (
        <p className="footer-note">
          Demo mode: your shop is saved only on this device.
        </p>
      )}
    </>
  );
}
