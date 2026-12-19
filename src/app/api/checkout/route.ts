import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { siteUrl, stripe } from "@/lib/stripe";

// Starts a Stripe Checkout session for the Pro subscription.
export async function POST() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user) return NextResponse.redirect(`${siteUrl()}/login?next=pro`, 303);

  const admin = createAdminClient();
  const { data: profile } = await admin.from("profiles").select("stripe_customer_id").eq("id", user.id).maybeSingle();
  let customer = profile?.stripe_customer_id as string | undefined;
  if (!customer) {
    const c = await stripe().customers.create({ email: user.email, metadata: { user_id: user.id } });
    customer = c.id;
    await admin.from("profiles").update({ stripe_customer_id: customer, updated_at: new Date().toISOString() }).eq("id", user.id);
  }

  const session = await stripe().checkout.sessions.create({
    mode: "subscription",
    customer,
    client_reference_id: user.id,
    line_items: [{ price: process.env.STRIPE_PRICE_ID!, quantity: 1 }],
    allow_promotion_codes: true,
    success_url: `${siteUrl()}/?pro=welcome`,
    cancel_url: `${siteUrl()}/?pro=cancelled`,
  });
  return NextResponse.redirect(session.url!, 303);
}
