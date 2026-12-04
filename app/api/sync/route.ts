import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "../../../lib/supabaseAdmin";
import { applyImport, type ParsedExport } from "../../../lib/importLogic";
import { logActivity } from "../../../lib/activityLog";

// Plain "1.5.0" style dotted version strings, compared numerically part by
// part (not string comparison, so "1.10.0" correctly beats "1.9.0"). Missing
// parts count as 0. Anything unparseable, or no stored version yet, counts
// as "newer" so the very first sync always gets recorded.
function isVersionNewer(next: string, current: string | null): boolean {
  if (!current) return true;
  const a = next.split(".").map((n) => parseInt(n, 10) || 0);
  const b = current.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) return diff > 0;
  }
  return false;
}

// One line per sync in Vercel's logs (2026-12-04): a friend's main stopped
// syncing on Dec 1 with nothing to show why
export async function POST(req: NextRequest) {
  const info: { name: unknown; addon: unknown } = { name: null, addon: null };
  const res = await handle(req, info);
  if (res.status >= 400) {
    try {
      const err = await res.clone().json();
      console.warn("[sync] failed", res.status, JSON.stringify({ name: info.name, addon: info.addon, error: err?.error }));
    } catch {
      console.warn("[sync] failed", res.status, JSON.stringify({ name: info.name, addon: info.addon }));
    }
  } else {
    console.info("[sync] ok", JSON.stringify({ name: info.name, addon: info.addon }));
  }
  return res;
}

async function handle(req: NextRequest, info: { name: unknown; addon: unknown }) {
  let body: { token?: string; data?: ParsedExport; trayVersion?: string };
  try {
    body = await req.json();
  } catch (e) {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const token = body.token;
  const parsed = body.data;
  info.name = parsed?.basic?.name ?? null;
  info.addon = (parsed as { meta?: { addonVersion?: string } } | undefined)?.meta?.addonVersion ?? null;
  if (!token || !parsed) {
    return NextResponse.json({ error: "Missing token or data" }, { status: 400 });
  }

  let characterId: string | null = null;

  // 1. Old-style per-character token - still honored for anyone set up
  //    before account-level tokens existed.
  const { data: charTokenRow } = await supabaseAdmin
    .from("character_sync_tokens")
    .select("character_id")
    .eq("token", token)
    .maybeSingle();

  if (charTokenRow) {
    characterId = charTokenRow.character_id;
  } else {
    // 2. Account-level token - find the owner, then find (or create) the
    //    character this export is for.
    const { data: userTokenRow } = await supabaseAdmin
      .from("user_sync_tokens")
      .select("user_id")
      .eq("token", token)
      .maybeSingle();

    if (!userTokenRow) {
      return NextResponse.json({ error: "Unknown sync token" }, { status: 401 });
    }
    const userId = userTokenRow.user_id;

    // Sometimes the name arrives as "Diyos-Forever" (2026-12-03, a friend's
    // sync failed on the two-word check, and didn't match their existing
    // "Diyos Forever"), so hyphens and underscores count as the space
    let gameName = String(parsed.basic?.name ?? "")
      .replace(/[-_,]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!gameName) {
      return NextResponse.json(
        { error: "Export is missing a character name - update the addon and try again." },
        { status: 400 }
      );
    }

    // WoW Forever is realmless - every character has a real first+last
    // name in-game (see the 2026-09-25 chat), and `characters.name` is
    // required by a DB check constraint (characters_name_two_words) to be
    // exactly that two-word name. There is no separate realm concept here
    // at all - an earlier version of this route mistakenly tried to build
    // a second name-component out of GetRealmName()'s return value, which
    // just produced a bogus THIRD word and broke every new-character sync
    // (still hitting the same check constraint, just for a different
    // reason). Matching and creating both just use gameName directly now.
    let { data: exactMatch } = await supabaseAdmin
      .from("characters")
      .select("id")
      .eq("user_id", userId)
      .ilike("name", gameName)
      .maybeSingle();

    // More than two words (2026-12-04): the tooltip the addon reads the
    // name from carries a PvP rank title ("Sergeant Diyos Forever"), so a
    // friend's main failed every sync from the day they ranked up. Any two
    // words in a row that name exactly one of this user's characters is
    // them.
    const words = gameName.split(" ");
    if (!exactMatch && words.length > 2) {
      const { data: mine } = await supabaseAdmin.from("characters").select("id, name").eq("user_id", userId);
      const pairs = new Set(words.slice(0, -1).map((w, i) => `${w} ${words[i + 1]}`.toLowerCase()));
      const hits = (mine ?? []).filter((c) => pairs.has(String(c.name).toLowerCase()));
      // The game's own first name for them (UnitFullName stops at the
      // space) says where the name starts in the title, e.g. "Diyos Forever
      // the Explorer" or "Champion Diyos Forever"
      const first = String(parsed.basic?.fullName ?? parsed.basic?.nameProbe?.unitName ?? "").split(/[\s-]/)[0].toLowerCase();
      const at = first ? words.findIndex((w) => w.toLowerCase() === first) : -1;
      if (hits.length === 1) exactMatch = { id: hits[0].id };
      else if (hits.length === 0 && at >= 0 && at < words.length - 1) {
        // A character the site doesn't have yet: created under the plain name
        gameName = `${words[at]} ${words[at + 1]}`;
      } else {
        return NextResponse.json(
          {
            error:
              `The addon reported this character's name as "${gameName}" (a title in front of the name?). ` +
              `In game, type /wft setname followed by the full name (e.g. /wft setname ${words.slice(-2).join(" ")}), then sync again.`,
          },
          { status: 400 }
        );
      }
    }

    // Only a first name (2026-12-04): the addon falls back to UnitName, which
    // stops at the space, when the player's tooltip doesn't show the full
    // name and /wft setname was never run. Match it to one of this user's
    // characters with that first name - by class, then race, when they
    // have several (a friend has Diyos Bank, Diyos Magik and Diyos Forever).
    let firstNameMatch: { id: string } | null = null;
    if (!gameName.includes(" ")) {
      // The addon's auto name probe (1.9.26+), to see in Vercel's logs why
      // only a first name came through
      console.warn("[sync] first name only", JSON.stringify({ name: gameName, probe: parsed.basic?.nameProbe ?? null }));
    }
    if (!exactMatch && !gameName.includes(" ")) {
      const { data: same } = await supabaseAdmin
        .from("characters")
        .select("id, class, race")
        .eq("user_id", userId)
        .ilike("name", `${gameName.replace(/[%_\\]/g, "\\$&")} %`);
      const lc = (s: unknown) => String(s ?? "").toLowerCase();
      let pick = same ?? [];
      if (pick.length > 1 && parsed.basic?.class) pick = pick.filter((c) => lc(c.class) === lc(parsed.basic?.class));
      if (pick.length > 1 && parsed.basic?.race) pick = pick.filter((c) => lc(c.race) === lc(parsed.basic?.race));
      if (pick.length === 1) {
        firstNameMatch = { id: pick[0].id };
      } else {
        return NextResponse.json(
          {
            error:
              `The addon only sees this character's first name ("${gameName}")` +
              (pick.length > 1 ? `, which matches ${pick.length} of your characters` : "") +
              `. In game, type /wft setname followed by the full name (e.g. /wft setname ${gameName} Lastname), then sync again.`,
          },
          { status: 400 }
        );
      }
    }

    if (exactMatch || firstNameMatch) {
      characterId = (exactMatch ?? firstNameMatch)!.id;
    } else {
      const { data: created, error: createError } = await supabaseAdmin
        .from("characters")
        .insert({
          user_id: userId,
          name: gameName,
          race: parsed.basic?.race || "Unknown",
          class: parsed.basic?.class || "Unknown",
          faction: parsed.basic?.faction ?? null,
          // The database requires every character to have a non-empty
          // main_spec, and a ruleset from a fixed set of values
          // (PVP/PVE/RPPVE/HARDCORE) - the addon doesn't know either at
          // creation time (see earlier discussion on ruleset not being
          // addon-detectable yet), so these are placeholders. Edit them
          // on the site afterward if they're wrong for this character.
          main_spec: "Unspecified",
          ruleset: "PVE",
          // Explicitly "Unspecified" rather than leaving this out of the
          // insert - the column's own default is "Main", which would
          // silently mark every auto-created character as a main even
          // though the addon has no way to actually know that.
          character_type: "Unspecified",
          level: typeof parsed.basic?.level === "number" ? parsed.basic.level : 1,
          guild: parsed.basic?.guild ?? null,
          // Flags this character on the website so the owner gets a
          // "Needs attention" banner prompting them to fill in the real
          // main spec and ruleset (the addon can't know either yet).
          needs_setup: true,
        })
        .select("id")
        .single();

      if (createError || !created) {
        return NextResponse.json(
          {
            error:
              "Could not create character: " +
              (createError?.message ?? "unknown error") +
              (createError?.message?.includes("characters_name_two_words")
                ? ` (the addon reported the name as "${gameName}" - if that's missing a first or last name, the addon isn't capturing the full name yet)`
                : ""),
          },
          { status: 500 }
        );
      }
      characterId = created.id;

      // Best-effort activity feed entry - never blocks the sync itself.
      try {
        await supabaseAdmin.from("activity_events").insert({
          character_id: characterId,
          user_id: userId,
          kind: "character_created",
          message: `${gameName} joined the roster`,
        });
      } catch {
        // ignored on purpose
      }

      // Site-wide Activity Log mirror (2026-10-03, see importLogic.ts's own
      // comment on why this mirrors the old activity_events insert above
      // rather than replacing it) - the one event in this route that
      // doesn't go through applyImport, so it needs its own logActivity call
      // rather than picking it up from that function's events array.
      void logActivity(supabaseAdmin, {
        userId,
        characterId,
        characterName: gameName,
        kind: "character_created",
        label: `${gameName} joined the roster`,
      });
    }
  }

  if (!characterId) {
    return NextResponse.json({ error: "Could not resolve a character for this token" }, { status: 500 });
  }

  const { data: character, error: charError } = await supabaseAdmin
    .from("characters")
    .select("id, active_spec, user_id")
    .eq("id", characterId)
    .single();

  if (charError || !character) {
    return NextResponse.json({ error: "Character not found" }, { status: 404 });
  }

  // Best-effort: record whatever addon/tray version this sync reports on
  // the account's profile, so the website itself can show an "update
  // available" banner instead of the desktop app nagging about it. Never
  // blocks the actual sync if this fails for any reason.
  //
  // Only ever moves the stored version FORWARD. Every character syncs
  // independently, each from its own SavedVariables file - if you've
  // logged into one character with the new addon but haven't touched an
  // alt since, that alt's export still carries the old version number.
  // The tray app re-syncs every enabled character on its own schedule
  // (e.g. after your PC wakes from sleep), so without this check that
  // alt's next sync would silently overwrite the account back to the old
  // version and the "update available" banner would reappear even though
  // you're actually up to date on the character you're playing.
  try {
    const addonVersion = (parsed as { meta?: { addonVersion?: string } }).meta?.addonVersion;
    const trayVersion = typeof body.trayVersion === "string" ? body.trayVersion : undefined;

    if (addonVersion || trayVersion) {
      const { data: currentProfile } = await supabaseAdmin
        .from("profiles")
        .select("addon_version, tray_version")
        .eq("id", character.user_id)
        .single();

      const versionUpdate: Record<string, string> = {};
      if (
        typeof addonVersion === "string" &&
        addonVersion &&
        isVersionNewer(addonVersion, currentProfile?.addon_version ?? null)
      ) {
        versionUpdate.addon_version = addonVersion;
      }
      if (trayVersion && isVersionNewer(trayVersion, currentProfile?.tray_version ?? null)) {
        versionUpdate.tray_version = trayVersion;
      }
      if (Object.keys(versionUpdate).length > 0) {
        await supabaseAdmin.from("profiles").update(versionUpdate).eq("id", character.user_id);
      }
    }
  } catch {
    // ignored on purpose
  }

  const { data: professions } = await supabaseAdmin
    .from("character_professions")
    .select("id, profession, skill")
    .eq("character_id", characterId);

  try {
    const result = await applyImport(
      supabaseAdmin,
      characterId,
      character.active_spec ?? 1,
      professions ?? [],
      parsed
    );
    return NextResponse.json({ ok: true, characterId, ...result });
  } catch (e) {
    console.error("[sync] import threw", e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Import failed" },
      { status: 500 }
    );
  }
}