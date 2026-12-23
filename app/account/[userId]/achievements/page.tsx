import { supabaseAdmin } from "../../../../lib/supabaseAdmin";
import { loadAccountViewData } from "../../../../lib/accountView";
import { loadAccountPrivacy } from "../../../../lib/accountPrivacy";
import { AchievementsBody } from "../AccountBodies";
import PrivateAccount from "../PrivateAccount";

// Account Achievements (2026-10-03) - account-wide badges plus a tab per
// character. Fetched with supabaseAdmin because it works for ANY account,
// not just your own; private accounts are turned away first.
export default async function AccountAchievementsPage({ params }: { params: Promise<{ userId: string }> }) {
  const { userId } = await params;
  if ((await loadAccountPrivacy(supabaseAdmin, userId)).isPrivate) return <PrivateAccount userId={userId} page="achievements" />;

  const { data: profileRow } = await supabaseAdmin.from("profiles").select("display_name").eq("id", userId).maybeSingle();
  const data = await loadAccountViewData(supabaseAdmin, userId, null, false);
  return <AchievementsBody userId={userId} name={profileRow?.display_name ?? "Account"} data={data} />;
}
