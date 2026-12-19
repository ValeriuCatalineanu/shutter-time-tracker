import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a Server Component: the proxy refreshes the session instead.
        }
      },
    },
  });
}

/** The signed-in user and their Pro flag, or nulls when signed out or not configured. */
export async function getAccount() {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) return { user: null, isPro: false, configured: false };
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return { user: null, isPro: false, configured: true };
  const { data: profile } = await supabase.from("profiles").select("is_pro").eq("id", data.user.id).maybeSingle();
  return { user: { id: data.user.id, email: data.user.email ?? "" }, isPro: !!profile?.is_pro, configured: true };
}
