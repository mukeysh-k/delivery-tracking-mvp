"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { BrandBar, Spinner, LoadingScreen } from "@/components/ui";
import { getStore } from "@/lib/store";
import { recentPeople, type SavedPerson } from "@/lib/insights";
import { planUsage, type PlanUsage } from "@/lib/plans";
import type { Shop } from "@/lib/types";

export default function NewDeliveryPage() {
  const router = useRouter();
  const [shop, setShop] = useState<Shop | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [usage, setUsage] = useState<PlanUsage | null>(null);
  const [customers, setCustomers] = useState<SavedPerson[]>([]);
  const [riders, setRiders] = useState<SavedPerson[]>([]);
  const [form, setForm] = useState({
    customerName: "", customerMobile: "", riderName: "", riderMobile: "",
    pickupNote: "", dropNote: "", orderRef: "",
  });
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  useEffect(() => {
    void (async () => {
      const current = await getStore().currentShop();
      if (!current) {
        router.replace("/");
        return;
      }
      setShop(current);
      const past = await getStore().listDeliveries(current.id).catch(() => []);
      setUsage(planUsage(current.plan, current.planExpiresAt, past));
      setCustomers(recentPeople(past, "customer"));
      setRiders(recentPeople(past, "rider"));
      setLoading(false);
    })();
  }, [router]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!shop || submitting) return;
    setError("");
    setSubmitting(true);
    try {
      const delivery = await getStore().createDelivery(shop.id, form);
      sessionStorage.setItem("dtmvp_just_created", delivery.id);
      router.push("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setSubmitting(false);
    }
  }

  if (loading) return <LoadingScreen />;

  return (
    <>
      <BrandBar />
      <p>
        <Link href="/" className="link-btn">
          ← Back to deliveries
        </Link>
      </p>
      <h1>Create delivery</h1>
      <p className="subtitle">
        Only these details. You will get a customer link and a rider link.
      </p>
      {usage && usage.remaining !== null && (
        <div className={usage.atLimit ? "error show" : "success"}>
          {usage.atLimit ? (
            <>
              Aaj ki {usage.plan.dailyLimit} delivery ki limit khatam ho gayi hai.
              Kal phir free delivery milengi, ya{" "}
              <Link href="/plans">Starter plan dekho — 15/day, ₹299/month</Link>.
            </>
          ) : (
            <>
              {usage.plan.name} plan · aaj {usage.usedToday}/{usage.plan.dailyLimit}{" "}
              delivery use ho gayi, {usage.remaining} bachi hai.
            </>
          )}
        </div>
      )}
      <section className="card">
        <form noValidate onSubmit={onSubmit}>
          {customers.length > 0 && (
            <>
              <label>Recent customers — tap to fill</label>
              <div className="saved-people">
                {customers.map((c) => (
                  <button key={c.mobile} type="button" className="saved-chip"
                    onClick={() => setForm((f) => ({ ...f, customerName: c.name, customerMobile: c.mobile, dropNote: c.dropNote || f.dropNote }))}>
                    👤 {c.name}
                  </button>
                ))}
              </div>
            </>
          )}
          <label htmlFor="customer-name">Customer name</label>
          <input
            id="customer-name"
            name="customerName" value={form.customerName} onChange={set("customerName")}
            autoComplete="off"
            placeholder="e.g. Priya Sharma"
            required
          />
          <label htmlFor="customer-mobile">Customer mobile</label>
          <input
            id="customer-mobile"
            name="customerMobile" value={form.customerMobile} onChange={set("customerMobile")}
            inputMode="numeric"
            autoComplete="off"
            placeholder="10-digit mobile"
            required
          />
          {riders.length > 0 && (
            <>
              <label>Recent riders — tap to fill</label>
              <div className="saved-people">
                {riders.map((r) => (
                  <button key={r.mobile} type="button" className="saved-chip"
                    onClick={() => setForm((f) => ({ ...f, riderName: r.name, riderMobile: r.mobile }))}>
                    🛵 {r.name}
                  </button>
                ))}
              </div>
            </>
          )}
          <label htmlFor="rider-name">Rider name</label>
          <input
            id="rider-name"
            name="riderName" value={form.riderName} onChange={set("riderName")}
            autoComplete="off"
            placeholder="e.g. Ramesh"
            required
          />
          <label htmlFor="rider-mobile">Rider mobile</label>
          <input
            id="rider-mobile"
            name="riderMobile" value={form.riderMobile} onChange={set("riderMobile")}
            inputMode="numeric"
            autoComplete="off"
            placeholder="10-digit mobile"
            required
          />
          <label htmlFor="pickup-note">Pickup note</label>
          <textarea
            id="pickup-note"
            name="pickupNote" value={form.pickupNote} onChange={set("pickupNote")}
            placeholder="Where the rider picks up — e.g. Shop counter, ask for the blue bag"
          />
          <label htmlFor="drop-note">Drop note</label>
          <textarea
            id="drop-note"
            name="dropNote" value={form.dropNote} onChange={set("dropNote")}
            placeholder="Where the rider delivers — e.g. Green Heights, Tower B, near the main gate"
          />
          <label htmlFor="order-ref">
            Order reference <span className="hint">(optional)</span>
          </label>
          <input
            id="order-ref"
            name="orderRef" value={form.orderRef} onChange={set("orderRef")}
            autoComplete="off"
            placeholder="e.g. Bill no. 123"
          />
          <button
            className="btn btn-primary"
            type="submit"
            disabled={submitting || Boolean(usage?.atLimit)}
            aria-busy={submitting}
          >
            {submitting ? (
              <>
                <Spinner /> Creating delivery…
              </>
            ) : (
              "Create delivery & links"
            )}
          </button>
          {error && (
            <div className="error show" role="alert">
              {error}
            </div>
          )}
        </form>
      </section>
    </>
  );
}
