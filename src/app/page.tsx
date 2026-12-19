import Tracker from "@/components/Tracker";
import { getAccount } from "@/lib/supabase/server";

// Depends on the signed-in user, so render on every request.
export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: PageProps<"/">) {
  const [account, params] = await Promise.all([getAccount(), searchParams]);
  const pro = typeof params.pro === "string" ? params.pro : undefined;
  return <Tracker user={account.user} isPro={account.isPro} accountsEnabled={account.configured} proParam={pro} />;
}
