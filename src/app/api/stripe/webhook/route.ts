import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { stripe } from "@/lib/stripe";

const ACTIVE = new Set(["active", "trialing"]);

// Keeps profiles.is_pro in step with the customer's subscription.
export async function POST(req: Request) {
  const sig = req.headers.get("stripe-signature");
  const body = await req.text();
  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(body, sig!, process.env.STRIPE_WEBHOOK_SECRET!);
  } catch {
    return NextResponse.json({ error: "bad signature" }, { status: 400 });
  }

  const admin = createAdminClient();
  switch (event.type) {
    case "checkout.session.completed": {
      const s = event.data.object;
      if (s.client_reference_id && typeof s.customer === "string") {
        await admin.from("profiles").update({ stripe_customer_id: s.customer, updated_at: new Date().toISOString() }).eq("id", s.client_reference_id);
      }
      break;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const sub = event.data.object;
      const customer = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
      const isPro = event.type !== "customer.subscription.deleted" && ACTIVE.has(sub.status);
      const { error } = await admin
        .from("profiles")
        .update({ is_pro: isPro, subscription_status: sub.status, updated_at: new Date().toISOString() })
        .eq("stripe_customer_id", customer);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      break;
    }
  }
  return NextResponse.json({ received: true });
}
