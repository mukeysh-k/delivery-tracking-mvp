"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { BrandBar, Spinner } from "@/components/ui";
import { getStore } from "@/lib/store";
import type { Shop } from "@/lib/types";

export default function NewDeliveryPage() {
  const router = useRouter();
  const [shop, setShop] = useState<Shop | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    void (async () => {
      const current = await getStore().currentShop();
      if (!current) {
        router.replace("/");
        return;
      }
      setShop(current);
      setLoading(false);
    })();
  }, [router]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!shop || submitting) return;
    setError("");
    setSubmitting(true);
    const data = new FormData(event.currentTarget);
    const field = (name: string) => String(data.get(name) ?? "");
    try {
      const delivery = await getStore().createDelivery(shop.id, {
        customerName: field("customerName"),
        customerMobile: field("customerMobile"),
        riderName: field("riderName"),
        riderMobile: field("riderMobile"),
        pickupNote: field("pickupNote"),
        dropNote: field("dropNote"),
        orderRef: field("orderRef"),
      });
      sessionStorage.setItem("dtmvp_just_created", delivery.id);
      router.push("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setSubmitting(false);
    }
  }

  if (loading) return <p className="loading">Loading…</p>;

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
      <section className="card">
        <form noValidate onSubmit={onSubmit}>
          <label htmlFor="customer-name">Customer name</label>
          <input
            id="customer-name"
            name="customerName"
            autoComplete="off"
            placeholder="e.g. Priya Sharma"
            required
          />
          <label htmlFor="customer-mobile">Customer mobile</label>
          <input
            id="customer-mobile"
            name="customerMobile"
            inputMode="numeric"
            autoComplete="off"
            placeholder="10-digit mobile"
            required
          />
          <label htmlFor="rider-name">Rider name</label>
          <input
            id="rider-name"
            name="riderName"
            autoComplete="off"
            placeholder="e.g. Ramesh"
            required
          />
          <label htmlFor="rider-mobile">Rider mobile</label>
          <input
            id="rider-mobile"
            name="riderMobile"
            inputMode="numeric"
            autoComplete="off"
            placeholder="10-digit mobile"
            required
          />
          <label htmlFor="pickup-note">Pickup note</label>
          <textarea
            id="pickup-note"
            name="pickupNote"
            placeholder="Where the rider picks up — e.g. Shop counter, ask for the blue bag"
          />
          <label htmlFor="drop-note">Drop note</label>
          <textarea
            id="drop-note"
            name="dropNote"
            placeholder="Where the rider delivers — e.g. Green Heights, Tower B, near the main gate"
          />
          <label htmlFor="order-ref">
            Order reference <span className="hint">(optional)</span>
          </label>
          <input
            id="order-ref"
            name="orderRef"
            autoComplete="off"
            placeholder="e.g. Bill no. 123"
          />
          <button
            className="btn btn-primary"
            type="submit"
            disabled={submitting}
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
