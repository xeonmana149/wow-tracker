import type { SupabaseClient } from "@supabase/supabase-js";

// An account's saved privacy settings (Account > Settings). A failed read
// throws instead of guessing "public", so a hiccup never shows a private page.
export type AccountPrivacy = { isPrivate: boolean; showPlaytime: boolean; showActivity: boolean };

export async function loadAccountPrivacy(client: SupabaseClient, userId: string): Promise<AccountPrivacy> {
  const { data, error } = await client
    .from("profiles")
    .select("profile_visibility, show_playtime, show_activity")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw error;
  return {
    isPrivate: data?.profile_visibility === "private",
    showPlaytime: data?.show_playtime !== false,
    showActivity: data?.show_activity !== false,
  };
}

// Characters their player has hidden, to leave out of the activity feeds
export async function hiddenCharacterIds(client: SupabaseClient): Promise<string[]> {
  const { data, error } = await client.from("characters").select("id").eq("hidden", true);
  if (error) throw error;
  return (data ?? []).map((c: { id: string }) => c.id);
}

// PostgREST filter that drops those characters but keeps account-wide rows
export const notHidden = (ids: string[]) => `character_id.is.null,character_id.not.in.(${ids.join(",")})`;
