import { supabaseAdmin } from "../../../../lib/supabaseAdmin";
import { loadAccountStatisticsData } from "../../../../lib/accountStatistics";
import { loadAccountPrivacy } from "../../../../lib/accountPrivacy";
import { StatisticsBody } from "../AccountBodies";
import PrivateAccount from "../PrivateAccount";

// Account Statistics (2026-10-03) - account-wide totals plus a tab per
// character. Fetched with supabaseAdmin because it works for ANY account,
// not just your own; private accounts are turned away first.
export default async function AccountStatisticsPage({ params }: { params: Promise<{ userId: string }> }) {
  const { userId } = await params;
  if ((await loadAccountPrivacy(supabaseAdmin, userId)).isPrivate) return <PrivateAccount userId={userId} page="statistics" />;

  const { data: profileRow } = await supabaseAdmin.from("profiles").select("display_name").eq("id", userId).maybeSingle();
  const data = await loadAccountStatisticsData(supabaseAdmin, userId);
  return <StatisticsBody userId={userId} name={profileRow?.display_name ?? "Account"} data={data} />;
}
