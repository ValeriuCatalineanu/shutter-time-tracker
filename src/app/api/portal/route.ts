import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { siteUrl, stripe } from "@/lib/stripe";

// Opens the Stripe customer portal so Pro members can change or cancel their plan.
export async function POST() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return NextResponse.redirect(`${siteUrl()}/login`, 303);
  const { data: profile } = await supabase.from("profiles").select("stripe_customer_id").eq("id", data.user.id).maybeSingle();
  if (!profile?.stripe_customer_id) return NextResponse.redirect(siteUrl(), 303);
  const portal = await stripe().billingPortal.sessions.create({ customer: profile.stripe_customer_id, return_url: siteUrl() });
  return NextResponse.redirect(portal.url, 303);
}
