import { NextRequest, NextResponse } from "next/server";
import { MAX_BUILDS, MAX_SETS } from "../../../lib/gearSets";
import { dropBuild, dropSet, putBuild, putSet, setsView, type Fail } from "../../../lib/gearSetStore";
import { supabaseAdmin } from "../../../lib/supabaseAdmin";

export const maxDuration = 60;

// A character's gear sets. Anyone can read them (unless the character is
// hidden); changing them needs its owner's session token
// (Authorization: Bearer <access token>). Every call answers with the lot.
//   GET     ?character=<id>[&brief=1]
//   PUT     { character, set } saves one, new or not
//   PUT     { character, build[, attach: <set id>] } saves a talent build
//   DELETE  { character, id } or { character, build: <id> }
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
const FAIL: Record<Fail, [string, number]> = {
  "not-yours": ["That isn't one of your characters.", 403],
  bad: ["Give the set a name first.", 400],
  "too-many": [`A character can have up to ${MAX_SETS} sets. Delete one first.`, 409],
  "bad-build": ["Give the build a name and at least one talent.", 400],
  "too-many-builds": [`A character can have up to ${MAX_BUILDS} talent builds. Delete one first.`, 409],
};

async function visitor(req: NextRequest): Promise<string | null> {
  const jwt = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  return jwt ? ((await supabaseAdmin.auth.getUser(jwt)).data?.user?.id ?? null) : null;
}

async function show(character: string, user: string | null, brief = false) {
  if (!/^[0-9a-f-]{36}$/i.test(character)) return reply({ error: "Which character?" }, 400);
  const view = await setsView(character, user, brief);
  return view ? reply(view) : reply({ error: "No such character." }, 404);
}

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  try {
    return await show(q.get("character") ?? "", await visitor(req), q.get("brief") === "1");
  } catch (e) {
    console.error("gear sets:", e);
    return reply({ error: "Couldn't load the gear sets. Try again in a minute." }, 503);
  }
}

async function change(req: NextRequest, how: (user: string, b: Record<string, unknown>) => Promise<"ok" | Fail>) {
  try {
    const user = await visitor(req);
    if (!user) return reply({ error: "Log in first." }, 401);
    const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!b || typeof b !== "object") return reply({ error: "That isn't valid." }, 400);
    const r = await how(user, b);
    if (r !== "ok") return reply({ error: FAIL[r][0] }, FAIL[r][1]);
    return await show(String(b.character), user);
  } catch (e) {
    console.error("gear sets:", e);
    return reply({ error: "Couldn't save that. Try again in a minute." }, 500);
  }
}
export const PUT = (req: NextRequest) => change(req, (user, b) => b.build ? putBuild(user, b.character, b.build, b.attach) : putSet(user, b.character, b.set));
export const DELETE = (req: NextRequest) => change(req, (user, b) => b.build ? dropBuild(user, b.character, b.build) : dropSet(user, b.character, b.id));
