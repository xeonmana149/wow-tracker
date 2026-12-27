# Forever UI continuation

## 2026-12-27 - Herb and ore sparkles removed (Claude) - 0.3.12

User: "remove loot sparkels from ore and stuff I will use another addon".

- NodeGlow.lua, its two textures, its option and tests/node_glow.py deleted. scripts/import-forever-node-glow.py would add it back: don't run it.
- QualityOfLife.lua, ns.RestoreGlowSettings: at the next login the soft-target settings it changed go back once (the game's default where the saved value was just the sparkles' own), then ForeverUIDB.nodeGlowState is cleared.
- "Quest loot sparkles" (the game's own loot glow) stays. OneForAll has its own "Sparkle on herbs & ore" option, separate from this.
- tests/runtest.py all pass. Backups: wow-tracker/output/forever-ui-backups/2026-12-27-node-glow/. Not tested in game.

## 2026-12-17 - Flight timer removed (Claude) - 0.3.10

User: "remove the flight time from wow forever addon".

- FlightTimer.lua deleted and taken out of the TOC: no more estimated time bar on taxi flights. The routes it learned (ForeverUIDB.flightTimes) are left in saved variables, unused.
- tests/scenario.lua: the flight timer checks are gone. tests/runtest.py all pass. Backups: wow-tracker/output/forever-ui-backups/2026-12-17-flight-timer/. Not tested in game.

## 2026-12-09 - Forever Gold takes the encyclopedia's minimap spot (Claude) - 0.3.9

User: "remove the enclopedia button in addon and put the wow forever gold button there instead".

- Minimap.lua: the encyclopedia cell (second in the row under the minimap) is gone; the Forever Gold shortcut moved into it from its own second row, which is gone too. The settings window's "Forever Encyclopedia - Show link" button and /fui encyclopedia stay.
- tests/scenario.lua: the minimap checks now expect Forever Gold in the second cell and no second row. tests/runtest.py all pass. Not tested in game.

## 2026-12-09 - The Forever Encyclopedia moves to the website (Claude) - 0.3.8

User: "can we remove the forever encylopedia from the game and put it all onto the website", then "Move everything" (the class trainer guide and gear tooltips too). The site has it at https://wow-tracker-amber.vercel.app/encyclopedia (items, NPCs, quests, dungeons, armory sets, professions and recipes, reputations, pet families and abilities, library books, trainers, objects, search).

- Removed from the TOC and the folder (17 files, about 21 MB of Lua): ReferenceData, IndependentReferenceData, IndependentFeatures, IndependentSkillUp, Trainer, BulkReferenceData, NpcReferenceData, NpcQuestRelations, NpcLocationsData, FavorEvidence, FavorVendorWatch, VendorStockData, QuestDiscoveryData, IndependentGearSupport, IndependentGearValue, Encyclopedia, QuestPage. Gone with them: the encyclopedia window and quest directory, the class trainer guide and its spellbook button, the low spell ranks prompt, the gear value and skill-up tooltips, book tracking and the Favor vendor watch. Saved variables they used are left alone.
- SmoothList.lua (new): the smooth-scrolling list code the settings window used, moved out of Encyclopedia.lua as ns.Smooth.
- Core.lua: ns.ENCYCLOPEDIA_URL and ns.ShowEncyclopediaLink (a popup with the address selected to copy; prints it in chat if the popup can't show). /fui encyclopedia and /fui guide show it. Minimap.lua: the encyclopedia button shows it. Options.lua: the Encyclopedia button shows it; the Class training and Kept spell ranks buttons and the low-rank check option are gone. Windows.lua: no trainer button on the trainer window.
- The site reads data/encyclopedia/*.json (wow-tracker repo), exported by scripts/export-encyclopedia-web.py. With the data files gone from here, it reads them from git at 5655369 (0.3.7). The local data builders (build-forever-bulk.py, build-forever-encyclopedia.py, build-independent-reference.py, import-forever-npcs.py, import-npc-quest-relations.py) still write into this folder: run them only together with that export, and don't add their output back to the TOC.
- Tests: tests/runtest.py all pass (encyclopedia, trainer guide, pet rank and Favor vendor checks removed; the minimap button check now expects the link popup). standalone_qol.py keeps its reward and camera checks. Deleted harnesses for removed files: bulk_reference, independent_engines, independent_features, reference_data, trainer_pages, trainer_pet_ranks, wishlist_migration. quest_marks.py still points at QuestMarks.lua, removed in 0.3.1. Backups: wow-tracker/output/forever-ui-backups/2026-12-09-encyclopedia-move/. Not tested in game.

## 2026-12-09 - Less Lua memory, and no doubled encyclopedia after a data rebuild (Claude) - 0.3.7

Request (relayed): "cut Forever UI's Lua memory" - StutterAlert showed ForeverUI at 287 MB, growing about 14 MB a session. Offline client, collectgarbage("count"): 198.0 MB after login -> 174.2 MB; after a data rebuild (vendor data changes during play) 297.1 MB -> 163.7 MB. No feature removed.

- Encyclopedia.lua, linkItemSource: an item's source records hold only the fields that are set (a constructor with nil fields still reserves room for all seven, on about 65,000 records). The "already listed" set is rebuilt from the list when missing.
- Encyclopedia.lua, end of RefreshData: the build-only sets (entry fuiLinked, item sourceLinkKeys) are freed; linkOne and linkItemSource rebuild one if a later addition needs it.
- Encyclopedia.lua, start of RefreshData - the growth: quest records are the reference data's own tables, and the build wrote rewardEntries/rewardKeys into them. A rebuild kept the old lists (pointing at the old item entries, and skipping the new ones because their keys were already set), so the whole previous encyclopedia stayed alive (~80 MB more each time the data changed) and quest rewards pointed at stale entries. Those two fields are cleared before building, and byCategory, findCache, itemCatalogCache and sourceIdx are dropped (they also held the old entries until the next search).
- Tests: tests/runtest.py all pass. Stale harnesses unchanged (reference_data, standalone_qol, trainer_pet_ranks lack ns.On/OnOptional stubs; quest_marks points at a removed QuestMarks.lua). Backups: wow-tracker/output/forever-ui-backups/2026-12-09-memory/.

## 2026-12-09 - No gaps in the small buff rows (Claude) - 0.3.6

User: "why is there a gap between buffs?" (a top row of 5, an empty slot, then 2). Cause: 0.3.5's combat change hid a remembered icon in place when its timer ran out, so its slot stayed empty until combat ended.

- TargetFrame.lua: mirrorTime returns true when it hides an expired icon; the mirror's OnUpdate then calls the new repackMirror, which lays the shown icons of each row out again in order, so the rest close up.
- tests/scenario.lua: one new check. Backups: wow-tracker/output/forever-ui-backups/2026-12-09-aura-gap/. Installed copy and the repo's addon/ForeverUI match. Not tested in game.

## 2026-12-09 - The small buff rows stay up in combat (Claude)

User: "why are the buffs under my nameplate hidden when in combat?" In combat this client stops handing addons the player's auras (the old dispelDiag lines show combat lookups returning nothing), so the copy read an empty list and hid every icon.

- TargetFrame.lua, fillMirror: in combat, if the first lookup for a row is unreadable (an error, nothing, or a secret value), that row is left as last seen instead of emptied. mirrorTime hides an icon when its timer runs out, so expiring buffs still go; the rows refresh on UNIT_AURA and when combat ends (PLAYER_REGEN_ENABLED). New auras gained mid-combat still can't be shown until combat ends.
- tests/scenario.lua: one new check. Backups: wow-tracker/output/forever-ui-backups/2026-12-09-aura-copy-combat/. Installed copy and the repo's addon/ForeverUI match. Not tested in game.

## 2026-12-09 - Objective tracker: a short Quests tab, only while minimised (Claude)

User, on 0.3.4's strip: "tab is way too long overlaps with tab above and is redunent has two quests bars?"

- ObjectiveTracker.lua: the tracker's own header gets a 96x18 "Quests" tab on its right, centred in the header's height (it was a full-width strip pinned to the header's top, which reached up into what sits above). The tab shows only while the whole tracker is minimised (showMainTab, hooked after the tracker's SetCollapsed/ToggleCollapsed and run on every styleAll); expanded, the Quests section's own header is the only Quests bar. The small minimise button stays either way.
- tests/scenario.lua: two new checks. Backups: wow-tracker/output/forever-ui-backups/2026-12-09-tracker-tab/. Installed copy and the repo's addon/ForeverUI match. Not tested in game.

## 2026-12-09 - Objective tracker header: a compact "Quests" strip (Claude)

User, on the collapsed tracker: "this is too large and should just says quests".

- ObjectiveTracker.lua, styleHeader: the tracker's own header (ObjectiveTrackerFrame.Header, "All Objectives") gets an 18px dark-and-gold strip across its top instead of a panel the full header height, with our own 11pt "Quests" label. The game's header text is hidden (alpha 0), never changed. Its minimise button is 14px and sits at the strip's right end. Section headers ("Quests", "Campaign", ...) are styled as before.
- tests/scenario.lua: one new check. Backups: wow-tracker/output/forever-ui-backups/2026-12-09-tracker-compact/. Installed copy and the repo's addon/ForeverUI match. Not tested in game.

## 2026-12-09 - Target of target built like the player and target frames (Claude)

User: "the target of target is not the same either" (screenshot: plain green health on a Paladin, no gold hairline on the bars, the portrait apart from the panel, name cut off).

- TargetFrame.lua, applyTargetOfTarget: the health bar is flagged fuiTargetHealth so the UnitFrameHealthBar_Update hook refills and recolours it after the client's own updates; borderBar on health and power; makeBody + placePortrait (portrait on the left) so the panel reaches in behind the portrait like the target frame; the name may be 8px wider than the health bar (alignBars' new nameRoom argument) instead of 12px narrower.
- healthColor: when a compound unit ("targettarget", "focustarget") answers secret, it asks about the same unit as "player", "target" or "focus" through UnitIsUnit, so the target of target on yourself gets your class colour.
- tests/scenario.lua: three new checks. Backups: wow-tracker/output/forever-ui-backups/2026-12-09-target-of-target/. Installed copy and the repo's addon/ForeverUI match. Not tested in game.

## 2026-12-09 - Objective tracker minimised at login, dark-and-gold headers (Claude)

User: "can we hide this quest thing by default like just have the all objectives be minimised when login or after reload and if you could theme it to be like my wow ui addon too".

- New file ObjectiveTracker.lua (in the toc after TargetFrame.lua), two switches in Options > UI Modules, both on by default (Core.lua DEFAULTS):
  - trackercollapse, "Objectives start minimised": at login and after /reload only (PLAYER_ENTERING_WORLD isLogin/isReload, not other loading screens), out of combat via ns.WhenSafe, ObjectiveTrackerFrame:SetCollapsed(true), the tracker's own collapse (falls back to clicking its minimise button). Expanding it by hand afterwards is untouched.
  - trackerstyle, "Objective tracker look": the container header ("All Objectives") and each section header ("Quests", "Campaign", ...) lose their banner art (Background alpha 0) for an ns.Panel dark panel with the gold hairline, bright-gold title; minimise buttons get a panel and a gold arrow kept gold through the arrow's SetAtlas. Re-checked after the tracker's Update (hooksecurefunc) so later sections are styled too. Textures and hooks only.
- Taint note: SetCollapsed is called from addon code once per login/reload, out of combat. If quest item buttons in the tracker ever report "action blocked" in combat, turn "Objectives start minimised" off.
- tests/scenario.lua: seven new checks. Backups: wow-tracker/output/forever-ui-backups/2026-12-09-objective-tracker/. Installed copy and the repo's addon/ForeverUI match. Not tested in game.

## 2026-12-09 - A small copy of your buffs and debuffs on the player frame (Claude)

User: "I want my buffs in the top right normally but smaller cloned version so I want debuffs on top of my name plate and they build upwards and then my buffs under my nameplate and they build downwards".

(An earlier same-day attempt that moved the game's BuffFrame onto the player frame, added a target-of-target aura row and removed the target name band was reverted at the user's request; none of it is in this version.)

- TargetFrame.lua, new module "playerauracopy" ("Small buffs and debuffs on the player frame", on by default in Core.lua DEFAULTS, can be turned off in Options > UI Modules): display-only 18px icons in the dark-and-gold style. Debuffs in rows of 8 above the player panel, wrapping upward (up to 16); buffs in rows of 8 below it, wrapping downward (up to 32). Each shows stacks, a timer under the icon and, for debuffs, a thin dispel-type colour line; hover for the tooltip.
- Read with C_UnitAuras.GetAuraDataByIndex("player", ...) in pcall, skipping secret values; updated on UNIT_AURA for the player, timers every 0.25s.
- The game's own BuffFrame and DebuffFrame are untouched in the top right (still where right-click cancels a buff).
- tests/scenario.lua: four new checks. Backups: wow-tracker/output/forever-ui-backups/2026-12-09-player-aura-copy/. Installed copy and the repo's addon/ForeverUI match. Not tested in game.

## 2026-12-04 - Role badges on the party portraits (Claude)

User: "re add dps, tank, healer icons on top of these for dungeons/raids". The portraits-only party frames (HealBot mode) faded the game's own role icon with the bars. Each party portrait now gets its own tank/healer/damage badge on the ring's top left (TargetFrame.lua: ns.PartyRoleBadge, ns.UpdatePartyRoles), from UnitGroupRolesAssigned, only inside a dungeon or raid and only when the member has a role. It is kept when the rest of the frame fades. Updates on group, role and zone changes. tests/scenario.lua: three new checks.

## 2026-12-03 - Party portraits stay with HealBot (Claude)

With HealBot loaded, the game's party frames no longer vanish: each member keeps its portrait and ring, clickable to target, while the bars, name and backdrop fade and the click area shrinks to the portrait (TargetFrame.lua: portraitOnly, restoreParty). Refreshed out of combat on group changes. The option now reads "Party portraits only when HealBot is on" (same setting key, partyHideWithHealBot). CompactPartyFrame has no portraits and is still hidden whole.

## 2026-12-02 - Character stat columns stay in combat (Claude)

Forever protects the character window in combat, and Character.lua used to put Blizzard's scrolling stat list back whenever that happened. Our columns are our own frames, so they now stay and keep updating; only resizing the window and Blizzard's list mouse wait until combat ends (Character.lua: m:SetMouse, m:ApplyPendingMouse). If the window is too narrow in combat, it still falls back to the native list.

## 2026-12-02 - No dungeon features of our own (Claude)

- User: "I want to keep the dungeon journal addon but remove our version of it and all shortcuts and tracker etc". Deleted DungeonTracker.lua (the instance quest tracker), ns.OpenDungeonJournal, `/fui instance` and `/fui journal`, the minimap's Dungeon Journal cell and the Options button.
- Encyclopedia.lua: no Dungeons tab; it opens on Armory. The dungeon records stay because item pages ("drops from") and the Quests tab's instance groups use them, but dungeons and bosses no longer open a page or show in search; a dungeon quest opens as the same quest in Quests.

## 2026-12-02 - Removed our copies of other addons; style 1 unit frames (Claude)

- User: "to remove bloat remove our version of healbot, decursive, threat plates and pallypower" and "remove our version of dungeon journal too". Deleted Healing.lua, HealingConfig.lua, Dispel.lua, Nameplates.lua, QuestMarks.lua (it drew on our nameplates), Blessings.lua and InstanceGuide.lua, with their options, slash commands (/fui heal, dispel, healauras, bless, profiles, healbind) and tests. The game's own nameplate settings stay under Nameplates.
- `/fui instance`, the minimap's guide button, dungeon-tracker quest rows and the options button now open the separate Dungeon Journal addon (/dj) through ns.OpenDungeonJournal().
- TargetFrame.lua: the game's party frames hide while HealBot is loaded (option partyHideWithHealBot, on by default).
- TargetFrame.lua, style 1 ("how can we make these plus target frames look better"): flat fills instead of the glossy texture; health in the class colour for players, red/yellow/green by reaction for creatures, grey when tapped by someone else; the panel now reaches in behind the portrait (skin.panel, one frame level under the unit frame) so portrait and bars read as one piece.

## 2026-12-01 - Blessings bar rides out blips (Claude)

- Blessings.lua: "sometimes my pallypower randomly goes red and changed to devotion aura nad like seal of righteousness for a second or two". For a moment the game sometimes answers nothing (your name, your spells, icons, your auras), and the bar showed that as an unknown paladin (given Devotion), the stand-in seal icon, and red "off".
- Now it keeps the last good answer: your own name (unitName("player")), your known spells (B.Mine, also always in combat), spell icons, and the group list when it comes back without you.
- The aura button only goes red once your aura has been off for 1.5 s (B.AURA_OFF_GRACE); until then it stays green and a click casts nothing, so a blip can't make a click turn the aura off.
- tests/scenario.lua: checks for each of these.

## 2026-12-01 - Dispel sound rings when the square goes purple (Claude)

- Dispel.lua: the in-combat purple square rang its sound when its pulse animation started, but the pulse loops forever, so after the first debuff later ones were silent until the out-of-combat check caught up. The sound now rings when the square appears (OnShow), and hiding stops the pulse so it restarts. New m:WireNativeAlert(button, ag).
- The alert plays on the Master channel instead of SFX, so a busy fight can't drop it.
- tests/scenario.lua: channel check updated; new check that the alert rings each time the square appears.

## 2026-12-01 - Dispel squares: yellow outline (Claude)

- User: "to the purple decursive thing add like a bright yellow outline
  highlight to make it stand out more". `Dispel.lua`: `addOutline` draws a
  steady 2 px bright yellow (1, 0.92, 0.1) frame, half outside the square,
  on both paths: the out-of-combat square (`r.outline`, shown with
  `r.flash`) and the in-combat native aura button (`button.fuiOutline`,
  shown and hidden with the button). Only the purple fill pulses.
  Tests: outline shows on the affected square only and clears with it.

## 2026-12-01 - Loot feed (Claude)

- User: fast loot is on but wants "a popup of the items I picked up like even
  just scrolling text", built into Forever UI. New `LootFeed.lua` (module
  `lootfeed`, on by default, movable as "Loot feed", default bottom right):
  up to 6 lines, newest at the bottom, icon + quality-coloured name + xN,
  each held 5 s then fading over 1 s; the same item within 3 s adds to its
  line; hover shows the item tooltip (and keeps it up). Source:
  CHAT_MSG_LOOT parsed with the client's LOOT_ITEM_*_SELF formats (others'
  loot ignored); if a message is secret, the next BAG_UPDATE_DELAYED diffs
  the bags instead. Money: PLAYER_MONEY gains within 2 s of a loot event.
  `/fui loot` shows samples. Mock learned CHAT_MSG_LOOT. Tests added.
- Installed (Core/toc kept at 0.2.0); previous copies in
  `output/forever-ui-backups/2026-12-01-loot-feed/installed`.

## 2026-12-01 - Blessings: per-person pop-out, aura never toggles off; dispels via native aura slots (Claude)

- User: blessings "doesnt seperate them", the aura button turns the aura off,
  and the aura goes black in combat. Class rows now pop out one bar per
  person on hover (`B.ShowPeople`/`B.HidePeople`, `ForeverUIBlessingPerson<n>`,
  out of combat only, closed on PLAYER_REGEN_DISABLED): green/red, time left,
  click = single blessing on that person. MyRows rows carry `people`.
  Aura: while it's on, type1 is cleared (and PostClick clears it after a
  cast); `B.auraOn` remembers the last readable state plus your own aura
  casts (UNIT_SPELLCAST_SUCCEEDED), so in combat it stays green. Tests added.
- User: dispel squares still only purple/sound out of combat. dispelDiag
  showed every C_UnitAuras lookup erroring in combat, filters too. Each
  square now also gets a Blizzard AuraContainer (CustomAuraContainerTemplate,
  slot "Dispel", filter `HARMFUL|RAID`) parented to plain party/raid frames
  (`m:UpdateVis`); its button shows a pulsing purple square, and the alert
  (`m:Alert`, 1 s throttle) rides on AddAuraShownAnimation's OnPlay. Notes
  "native: ..." go to dispelDiag; combat "nothing" lines no longer logged.
  Not checked in game: that OnPlay fires (sound) in combat.
- Installed; previous copies in
  `output/forever-ui-backups/2026-12-01-blessings-dispel/installed`.

## 2026-11-29 - Instance Guide: optional lead-ins don't hold the count back (Claude)

- User: Blackfathom showed 7/8 with "Trouble in the Deeps" (optional lead-in,
  6562) not done but its follow-up done. `G.OPTIONAL_LEADINS` (just 6562);
  `G:QuestProgress` counts one only once it's completed, so the card reads
  7/7 and the green tick can show. QuestRows uses the same table for the
  "Optional lead-in" label. Test in scenario.lua. Installed.

## 2026-11-27 - Instance Guide: green tick on finished dungeons (Claude)

- User: green tick at the bottom right of a card's art "when dungeon has been
  run and all quests completed". `G:HasRun` = a boss kill there: WoW Forever
  Tracker's per-character WFTSyncDB.bossGroups (`where` = instance name, read
  only, so earlier runs count) or Forever UI's own ns.db.dungeonRuns, noted on
  ENCOUNTER_END (OnOptional). `G:Finished` = run and done == total, nothing
  unknown (no quests counts as done). Tick: ReadyCheck-Ready, 22px. Tests added.

## 2026-11-27 - Blessing bars long like PallyPower (Claude)

- User: "make the pallypower bar longer like actual pallypower so I can see
  the colour properly". Rows are 96x24 (was 28x28 squares): icon at the left,
  count/timer inside at the right, stronger red/green tint across the bar.
  Still no name text. B.ROW_W exposed; test updated.

## 2026-11-27 - Damage meter taint: removed Open Damage Done in instances (Claude)

- User error: DamageMeterEntry.lua:535 "attempt to compare field 'specIconID'
  (a secret number value, while execution tainted by 'ForeverUI')", x102.
  `instanceEntry` called DamageMeter's own Lua (SetSessionWindowDamageMeterType,
  SetSessionWindowMinimized, Show) on dungeon entry, storing tainted state in
  the meter. Now it only calls C_DamageMeter.ResetAllCombatSessions. The
  meterInstanceOpen option was removed from Options. Never call DamageMeter
  Lua methods that change its state. Tests updated.

## 2026-11-27 - Apply blessing no longer renews blessings still on (Claude)

- User: "make my pally power not reapply buffs to players I already have
  buffed". `B.NextCast` had a second pass that recast any blessing under
  `B.SOON` (2 min) left on people who still had it. It now only casts on
  rows with someone missing it; the gold timer still warns, and an expired
  blessing becomes missing. Tooltip and test updated.

## 2026-11-27 — Talent rank 1 (Seal of Command) in low ranks and trainer (Claude)

- User: Seal of Command wasn't upgraded or offered. Its rank 1 (20375) comes
  from the talent and isn't in `TRAINER_SPELLS` (ranks 2-5 are), so the bar
  spell matched nothing. `BuildLowRanks` now names/ranks unknown bar spells
  via the game (`gameSpellRank`: GetSpellName + subtext "Rank n") and
  compares against the best trained rank. The trainer list's talent rule
  also counts "you know it by name" (`knowsByName`) for rank > 1, since
  rank 1 isn't in the data. Tests added.

## 2026-11-27 — "Low spell ranks" prompt with Update all (Claude)

- User: the low-rank feature should be its own window, "exactly like" the
  OneForAll prompt, and update the buttons itself. `Trainer.lua` now has
  `trainer:RankPrompt/FillRankPrompt/CheckLowRanks/UpgradeAll/UpgradeEntry`
  (ported from OneForAll UI/LowRank.lua, our panel/button style): title
  "Low spell ranks", a row per spell "Rank x > Rank y (n buttons)" with Keep,
  Later and Update all (pickup new rank + PlaceAction per slot, old rank off
  the cursor, verified by GetActionInfo). `NotifyLowRanks` opens it instead
  of the trainer window. Waits for combat to end; refreshes on
  ACTIONBAR_SLOT_CHANGED while open.
- Why it never appeared: the check waits until the trainer closes, and
  `trainerOpen` only cleared on TRAINER_CLOSED. Now also on
  ClassTrainerFrame OnHide and PLAYER_INTERACTION_MANAGER_FRAME_HIDE
  (trainer type). The lowRankDiag log is removed again. Tests added.

## 2026-11-27 — Low-rank check logs what it sees (Claude)

- User: the low-rank prompt didn't appear after training. Option is on and
  nothing is kept. `BuildLowRanks` now writes `ForeverUIDB.lowRankDiag`
  (rows found, class, and up to 40 bar spells: slot=id, name, rank, best
  known rank) to tell "game already upgraded the bars" from "ids don't match
  the trainer data". Temporary; remove once explained.

## 2026-11-27 — Trainer: higher talent ranks aren't "Talent required" (Claude)

- User (level 33 paladin): Seal of Command Rank 2 sat under a red "Level 30"
  as "Talent required" though the trainer sells it. The data flags every rank
  of a talent spell; only rank 1 needs the talent. `trainer:BuildList` clears
  `talent` for your own class when you know any rank of that spell, so it
  lands in "Available now". Test added.

## 2026-11-27 — Blessing timers beside the icons (Claude)

- User: timers hard to read; put them beside the icons, better colour.
  `r.count` now sits LEFT of the square's right edge +4, 11pt OUTLINE.
  Colours: time left near-white, under 2 min (`B.SOON`) gold, missing
  counts red (Apply too).

## 2026-11-27 — Blessings bar: icon-only squares (Claude)

- User: "shrink this and remove text, icons are enough". `ROW_W, ROW_H`
  = 28 (was 170 x 26): every button is a square with a centred 22px icon.
  Labels hidden (still set, for tooltips/tests). Kept a small 8pt
  count/timer in the icon's bottom-right (missing "x/y" or time left) and
  a 2px class-colour stripe under class/person icons. Aura "off" text
  hidden (red tint says it). Gear moved above the bar, left of the lock
  grip, with its own panel. Status tint unchanged. Test updated.

## 2026-11-27 — Legacy numbers confirmed; diagnostics removed (Claude)

- User confirmed the yellow card numbers are centred. Removed the legacy
  position logging (`logLegacyCard`, parts log, timed diag); the saved
  `legacyDiag`/`legacyParts` keys are cleared on next use. Kept
  `LEGACY_NUMBER_POS` and the SetPoint re-place hook.

## 2026-11-27 — Blessing bar status colours; card number nudge (Claude)

- User: colour the blessings bar like PallyPower, red = not active, green =
  active. `makeRow` adds `r.tint` (BACKGROUND -6, above the panel bg);
  `B.Tint(r, "on"|"off"|nil)` with `B.TINT`. Aura: green when your aura is
  up, red when off. Apply: red while anyone is missing a blessing, green
  otherwise. Class/person rows: red if anyone's missing it, else green.
  Tests added (scratch `bless_block.lua` is stale; tests edited in place).
- Legacy: the log showed the yellow card numbers are `Shield.Points` at icon
  centre -0.5; the art is centred in its image (rim centre 127.5/256), so the
  ~1.5px right is the "1" glyph's ink. Card x now -1.5.

## 2026-11-27 — Real cause of the off-centre Legacy number (Claude)

- The big "Legacy Points" shield is the RewardTrackPage emblem
  (`page.Icon`/`page.Points`), placed in `skinLegacy`, not
  `skinLegacyShield`: its -2 sideways shift was the ~4px seen in every
  screenshot. Now 0 (y -13 kept). Test added.
- `skinLegacyShield` never ran in game (no `Shield` on those frames; the
  parts log stayed empty), so the yellow challenge-card shields are the
  game's own. Measured: their number sits ~1.5px right. `logLegacyCard`
  writes one card's keys/types/centres to `ForeverUIDB.legacyParts.cardKeys`
  so the number can be placed next.

## 2026-11-27 — Compact chat input label (Claude)

- User: make the "[1. General - Stonetalon Mou..." label in the chat input
  a lot smaller so there's room to type. `Chat.lua` `compactHeader`
  (`ns.CompactChatHeader`): header and suffix font 9, drops " - Zone" from
  numbered channels ("[1. General]"), then resets the text insets to
  15 + label width like the game does. Hooked on `ChatEdit_UpdateHeader`
  and the edit box's `UpdateHeader`. Tests added.
- Legacy shields: `ForeverUIDB.legacyParts[kind]` now logs each shield's
  keys/regions straight away (the timed log never ran: likely no
  `Shield.Points` in game).

## 2026-11-27 — Legacy shield number: re-place + per-shield log (Claude)

- Offset 0 changed nothing in game (big Tree summary number still ~4px
  left); the small Challenges shield is centred. Suspect the game re-places
  the big one, or its visible number isn't `Shield.Points`.
- `skinLegacyShield` re-applies its anchor whenever `Points:SetPoint` is
  called by anyone else, and 1 s later writes `ForeverUIDB.legacyDiag[iconWidth]`:
  icon/number centres, the number's anchor, and every FontString (text@centreX,
  `*` = Points) in the shield's parent. Test covers the re-place.
- User: the yellow card shields are slightly off too, and each shield should
  have its own position. `LEGACY_NUMBER_POS` holds x/y per kind (`tree`,
  `challenge`, `card`); `skinLegacyShield(shield, kind)`. Diag keyed by kind.

## 2026-11-27 — Legacy shield number centred (Claude)

- Measured three in-game screenshots: the summary number sat ~4px left of the
  shield's middle every time; the label was within 1px. `skinLegacyShield`'s
  default sideways nudge (-1.5) was the cause (~2.6 px/unit at the user's
  scale): default is now 0. Reward cards keep their own -0.5.
- Removed `centerUnderShield` (entry below): its log showed it only ever saw
  a "Legacy Points 6 / 65" string inside the shield, never the label.
  `ForeverUIDB.legacyDiag` is no longer written.
- Installed; previous copy in
  `output/forever-ui-backups/2026-11-27-legacy-number/installed`.

## 2026-11-27 — Legacy Points label centred under the shield (Claude)

- User: "this not being centered is annoying" (Legacy points summary). The
  number is centred on the emblem (art's dark body is centred in the TGA);
  the game's label sat ~3px right of the shield. `centerUnderShield` re-anchors
  any FontString of the summary that sits below the shield art to
  TOP of the art's BOTTOM, x 0, keeping its height. Runs for the tree and
  challenge summaries; waits until layout gives numbers. Untested in game.
- Still off in game (first version never ran: skin runs on show before
  layout). Now retries every 0.1 s (10 tries) until the art has positions,
  searches child frames two deep (not the Shield), takes any FontString whose
  top is below the art's middle, and writes what it saw to
  `ForeverUIDB.legacyDiag`.
- Installed; previous copy in
  `output/forever-ui-backups/2026-11-27-legacy-label/installed`.

## 2026-11-27 — Percent texts in fixed-width boxes (Claude)

- User screenshot: health "100%" ended ~4px left of mana "100%" though both
  anchor RIGHT -3. Both texts now get a fixed width (`PERCENT_W = 64`,
  right-justified, no wrap) so the edge doesn't depend on the client
  measuring the (possibly secret) text. Untested in game.
- Still ~2px short in game: health text offset now -1 (mana -3).
- Installed; previous copy in
  `output/forever-ui-backups/2026-11-27-percent-width/installed`.

## 2026-11-27 — Percentages lined up at the right, white health text (Claude)

- User: "i want the percentage in the same spot on both bars so put them at
  the end and make the health percentage whiter".
- Health text (`r.status`) and power text (`r.powerText`) both anchor
  `RIGHT` of their bar at -3, right-justified (the bars share a right edge).
  Health and power text colour 0.96 white (health was muted; power
  white too on request). Test checks the alignment.
- Installed; previous copy in
  `output/forever-ui-backups/2026-11-27-percent-align/installed`.

## 2026-11-27 — Health and mana percentages with hidden values (Claude)

- User: asked Codex for health and mana percentages on the healing frames
  "but it didn't". The text code existed but only ran on readable numbers;
  in groups this client hands back secret health/power, so it stayed blank.
- `Healing.lua`: when health or power is secret, the text comes from
  `UnitHealthPercent(unit, false, curve)` / `UnitPowerPercent(unit, nil,
  false, curve)` written with `SetFormattedText("%.0f%%", value)` (no Lua
  arithmetic on the value). Curve: `CurveConstants.ScaleTo100`, else
  `C_CurveUtil.CreateCurve()` with points (0,0) and (1,100). Falls back to the
  old text if any of it is missing. "Show missing health" still shows nothing
  for secret health (no way to compute it).
- Tests for both; suite passes. Installed; previous copy in
  `output/forever-ui-backups/2026-11-27-secret-percent/installed`.

## 2026-11-26 — Crafting boxes clear Auctionator's lines (Claude)

- User: the "To Craft / Profit" lines overlapped the Crafting cost box.
  Those lines are Auctionator's (`AuctionatorCraftingInfoProfessionsFrame`,
  a child of the SchematicForm anchored under the reagents).
- `positionProfessionEstimate`: when that frame (or the orders-page one)
  belongs to the form and is shown, the boxes go below it; width still
  follows the reagent group. Hooks its OnShow/OnHide/ShowIfRelevant to re-place.
- Test: cost box moves below Auctionator's frame and back when it hides.

## 2026-11-26 â€” Dispel in combat, second pass (Claude)

- User: "decursive still aint fixed". Flaw in the first pass: if the client
  returns no debuffs at all in combat (rather than secret types), the
  agreement check ran anyway and switched the filter off for the session.
- `m:Curable`: readable curable type first; otherwise in combat (or with
  hidden types) any non-dropped filter in `FILTERS` with a hit marks the
  square "Debuff". Filters: `HARMFUL|RAID_PLAYER_DISPELLABLE` and the
  classic `HARMFUL|RAID` (harmful + RAID = ones you can dispel). Each is
  checked only out of combat, and dropped (`m.filterBad[filter]`) if it
  returns something when nothing readable is yours to cure, or errors.
- `m:Note` logs what combat lookups returned, and any dropped filter, to
  `ForeverUIDB.dispelDiag` (40 lines) so a failure can be read from
  SavedVariables after a /reload.
- Tests updated (filter-aware mocks); suite passes. Installed; previous copy
  in `output/forever-ui-backups/2026-11-26-dispel-combat-v2/installed`.

## 2026-11-26 â€” No hold delay on the move grips (Claude)

- User: "remove the drag delay from healbot and pallypower". The healing
  frames' and blessings bar's corner grips start dragging on mouse-down
  (the 0.45 s hold is gone); tooltips say "Drag to move". Lock and
  combat rules unchanged. Tests updated; suite passes. Installed; previous
  copies in `output/forever-ui-backups/2026-11-26-no-drag-delay/installed`.

## 2026-11-26 â€” Lock grip on the blessings bar (Claude)

- User: "add a lock thing like the healbot one for our pallypower".
  `B.MakeLockHandle(f)`: the healing frames' 14px gold grip above the bar's
  top-right corner. Hold left-click to drag (saves `pos.blessings`),
  right-click toggles `ForeverUIDB.blessMoveLocked` (padlock shown).
- The bar frame is now a fixed two-button size (aura + Apply) with rows
  hanging below, so its saved center no longer shifts as rows change.
- Tests added; suite passes. Installed; previous copy in
  `output/forever-ui-backups/2026-11-26-blessings-lock/installed`.

## 2026-11-26 â€” Auto-Assign fills every class (Claude)

- User: "auto assign doesnt work". `B.Plan` only planned classes in the
  group, so solo or in a small group most window columns stayed empty.
  It now plans every class in `B.CLASSES` (absent ones by their usual
  role); the bar still only gets rows for classes with members, and the
  window dims absent ones. Test added; suite passes. Installed; previous
  copy in `output/forever-ui-backups/2026-11-26-autoassign/installed`.

## 2026-11-26 â€” Gear on the blessings bar (Claude)

- User: "add a little settings button to top right corner of my pallypower".
  `f.gear` (non-secure, `Art/meter-settings`) sits at the right of the aura
  row and toggles the assignment window; the aura's "off" note moved left
  of it. Test added; suite passes. Installed; previous copy in
  `output/forever-ui-backups/2026-11-26-blessings-gear/installed`.

## 2026-11-26 â€” Dispel squares light up in combat (Claude)

- User: "my decursive only pings when not in combat, like it should go
  purple and make the sound as soon as I can decurse". In combat the client
  hands addons each debuff's `dispelName` as a secret value, so `scan()`
  found nothing until combat ended.
- `Dispel.lua`: `scan()` now also says when types were hidden. When they
  are, `m:Curable` asks the client with the filter
  `HARMFUL|RAID_PLAYER_DISPELLABLE` (debuffs you can remove); any hit marks
  the square "Debuff" (purple, flash, alert sound). Out of combat, with
  everything readable, it checks the filter agrees with what you can cure;
  if not (client ignores the filter) `m.filterBad` turns it off for the
  session.
- Not checked in game: that this client honours that filter in combat.
- Tests added; suite passes. Installed; previous copy in
  `output/forever-ui-backups/2026-11-26-dispel-combat/installed`.

## 2026-11-26 â€” Blessings bar and window laid out like PallyPower (Claude)

- User: "replicate design of pallypower, so aura on top, then can remove
  seals, and just have an apply blessing button you can keep clicking and it
  will go down the list below", then (window screenshot) "we need a settings
  thing like this too". Still our own code; no seals anywhere.
- Bar, top to bottom: your aura (`f.aura`; click casts, right-click/Shift
  picks the next one you know, lights up with "off" when it isn't on you),
  **Apply blessing** (`f.apply`; PreClick re-aims it out of combat at
  `B.NextCast(rows)`: missing blessings first, class rows before
  exceptions, then anything under `B.SOON` = 120 s), then the class and
  exception rows (shifted two slots down; bar height = rows + 2).
- Auras: `B.AURAS`/`B.AURA_ORDER`/`B.AURA_PREFS`; `plan.auras[paladin]`,
  one different aura each, Holy takes Concentration. Sync: `K` gained a 4th
  field (known auras) and a 5th (Symbols of Kings count); new `U|pal|aura`
  (hand-picked aura) and `C` (Clear). Your own spells/role now come from
  your spellbook and talents directly, so it works solo too.
- Window (`/fui bless`): aura column then every class (absent classes
  dimmed), a row per paladin with role, known blessings and symbols, and
  Options / Auto-Assign / Clear / Refresh. People list below in three
  columns; the window grows to fit.
- Tests extended (aura, Apply, Clear, window columns); suite passes.
  Installed; previous copy in
  `output/forever-ui-backups/2026-11-26-blessings-v2/installed`.

## 2026-11-26 â€” Paladin blessings, planned by spec, 0.3.0 (Claude)

- User: wants a PallyPower-style module "themed like my ui and integrated",
  then "can our pally power clone be better though like account for class
  specs? ... a survival hunter would be melee and probably want might or
  kings". New `Blessings.lua` (module `blessings`, on by default), written
  from scratch: PallyPower's licence is All Rights Reserved.
- Roles: each Forever UI player announces theirs from talents (most points;
  `B.TREE_ROLES`), else the game's group role, else the class
  (`B.CLASS_ROLE`); a role can be set by hand in the window
  (`ForeverUIDB.blessings.roleSet`).
- Plan (`B.Plan`): each class gets one blessing per paladin by the role most
  of it plays (`B.PREFS`; ties go to the class's usual role). Anyone whose
  role differs gets single blessings from the paladins whose class blessing
  they don't want (`plan.overrides`). Tanks never get Salvation.
- Sync over addon prefix `FUIBless`: `H` hello, `R|role`,
  `K|families|g`, `M|paladin|CLASS|family` and `O|paladin|member|family`
  (by-hand changes), `A` back to automatic. Paladins sort by name, so every
  copy plans the same.
- Bar (paladins only, Edit Mode "Paladin blessings"): a secure button per
  class and per exception. Left-click casts Greater (single if not known),
  right-click single, aimed at whoever is missing it. Attributes only change
  out of combat. Window: `/fui bless` or Options > Healing & Dispels.

## 2026-11-26 â€” In git and shipped as an opt-in download, 0.2.0 (Claude)

- User: "commit the Forever UI changes and release but make forever ui opt in
  in the tracker and not force download". `addon/ForeverUI` is now tracked
  in the site repo (`data/` and `Attribution/*.zip` are ignored, see
  `.gitignore`). Every release attaches `ForeverUIAddon.zip`, which holds the
  top-level files, `Art/` .tga/.ogg only and the `Attribution/` texts.
- The tray installs it only from its Settings "Install Forever UI" button,
  then auto-updates copies already installed. **Bump the version in both
  `ForeverUI.toc` and `Core.lua` (`ns.VERSION`)**: `scripts/release.mjs`
  refuses to run if they disagree.

## 2026-11-26 â€” Crafting cost box in the profession window (Claude)

- User: "say the cost of crafting something, like auction cost, put above
  estimated value". `Windows.lua` adds a "Crafting cost" box between the
  reagents and Estimated value: Per craft (all reagents for one Create),
  In your bags (value of reagents already held, from Forever Gold's
  `Char().bags`) and Still to buy. Prices are Forever Gold's cheapest source
  per reagent (`EvalRecipe().parts`, falling back to `AHPrice`/`VendorBuy`);
  hovering lists each reagent, its price and source. Missing prices show
  "+?". Estimated value's Cost stays (per item made).
- Placement: crafting cost first, the estimate only if both fit above the
  controls. Scenario test updated; both suites pass. Installed; previous
  copy in `output/forever-ui-backups/2026-11-26-craftcost/installed`.

## 2026-11-26 â€” Quest auto-accept takes every quest in a row (Claude)

- User: "make quest auto accept work from the dialogue menu with npc to
  accept all in a row automatically". It only acted when an NPC offered
  exactly one quest and no other gossip options, and ignored the classic
  QUEST_GREETING window, so multi-quest NPCs did nothing.
- `QualityOfLife.lua`: each GOSSIP_SHOW / QUEST_GREETING picks the next
  quest - finished turn-ins first (if turn-in is on), then available quests.
  The list reopens after each accept, so it chains. Quests beside other
  dialogue options are picked too; non-quest options never are. Still
  skipped: repeatable/daily, trivial (grey), unfinished turn-ins, Shift held.
  Unknown repeatability now counts as a normal quest. A quest picked in the
  last 15 s isn't re-picked (no loop on a full log). Greeting quests with no
  ID fall back to the title for that memory.
- `tests/quest_gossip.py` rewritten for the new rules (gossip + greeting);
  `tests/client.lua` knows QUEST_GREETING. Both suites pass. Option
  tooltips updated. Installed; previous copies in
  `output/forever-ui-backups/2026-11-26-quest-chain/installed`.
- Not checked in game: whether this client reopens the NPC list after an
  accept (if not, each talk to the NPC takes the next quest).

## 2026-11-26 â€” Edit Mode resizing, remembered windows, aligned header bars (Claude)

- Edit Mode / `/fui move` handles now resize: drag the gold corner grip or
  scroll over a handle (50â€“200%, saved in `ForeverUIDB.scale[key]`, applied
  before the position so the saved center holds). Right-click resets position
  and size. `ns.Place(frame, key, label, default, keep, opts)` gained `opts`:
  `noResize` (tooltip anchor, dispels), or `scaleOption`/`scaleMin`/`scaleMax`/
  `onScale` for elements with their own size setting (micro menu â†’
  `microScale`, healing frames â†’ `healScale`).
- Hidden elements (no group, no tracked dungeon) still get a dimmer
  "(hidden)" handle; handles follow show/hide/resize while Edit Mode is open;
  elements built while it is open get one too.
- `ns.Adopt(frame, key, label, ext)` lets another addon's self-saving frame
  join Edit Mode. Forever Gold's `ForeverGoldTracker` exposes
  `frame.fuiExternal` (save/getScale/setScale/reset; `opts.trackerScale`).
- `ns.RememberWindow(frame, key)`: Encyclopedia, Instance Guide, settings and
  Trainer guide reopen where they were left (`windowPos`) at their saved size
  (`windowScale`, bottom-right grip). Forever Gold's main window, route guide
  and sell panel now save their positions too (`mainPos`, `guidePos`, `sellPos`).
- Top-of-screen bars share one header spec: 22 high, 16px controls 2 apart,
  3 in. Dungeon tracker: header 24â†’22, width 230â†’260, one-line 12pt title (it
  wrapped "Excavation Site: Wetlands" onto two lines), red close + gold-line
  fold. Damage meter scale 0.8â†’22/28 so its 28-high title row draws 22.
  Farming tracker fold uses the same drawn gold âˆ’/+.
- Damage meter: leaving Edit Mode now keeps a native Edit Mode move instead
  of snapping back to the addon's older saved spot.
- Tests: both suites pass. Installed changed ForeverUI files; previous
  installed copies in `output/forever-ui-backups/2026-11-26-editmode-pass/installed`.
- Not checked in game: the look of the aligned bars, grip feel, and the
  Forever Gold/WoWForeverTracker changes (those ship with a tray release).

## 2026-11-22 â€” Minimap calendar icon

- Existing Forever UI and mailbox icons are single 128Ã—128 RGBA TGA textures,
  front-facing with soft transparent edges and warm gold artwork. The calendar
  uses the same format and a centered, compact silhouette.
- Mail is positioned to the left of the minimap; the calendar button sits
  below its right edge. The clock no longer opens the calendar.

## 2026-11-21 â€” Profession window interior

- The Camelot crafting page's `Profession-Background-Template2` parchment
  is hidden, allowing the shared dark panel to show through. Profession
  side tabs get the shared gold-edged panel while retaining their native
  icons, selected indicator, and interaction.
- Mock tests cover late addon loading, reopening, and preservation of recipe
  and tab art. The changed `Windows.lua` was installed with its previous
  version backed up under `output/forever-ui-backups/2026-11-21-professions`.
- This is one pass, not the completion of all remaining window interiors.
  Inspect the crafting page in game and continue the spellbook, talents,
  profession book, and other screen-specific art using client frame sources.

## 2026-11-21 â€” Codex continuation from Claude

User requested continuation of the full UI addon, prioritizing unfinished work
and fixes. Recovered Claude's latest handoff from its local project transcript:
shared window skins were implemented and installed; work then stopped while
diagnosing the missing Pawn upgrade arrow in Forever Gold's inventory.

### Existing implementation

- UI addon: `addon/ForeverUI`, interface 16001, version 0.1.0.
- Standard Lua addon API only; no client patching or injected code.
- Existing modules: action bars, XP/reputation, micro menu, bag bar, minimap,
  tooltips, cast bars, swing timers, auras, damage meter and shared window skins.
- `/fui` opens settings; `/fui move`, `/fui reset`, `/fui errors` are available.
- Inventory/mail/auction replacement remains in `addon/ForeverGold`.
- ForeverUI is intentionally excluded by local `.git/info/exclude`; leave it
  local until the user requests publication. No release/version bump performed.

### Fixes in this pass

- Installed Pawn 2.14.4 documents `PawnShouldItemLinkHaveUpgradeArrow(link,
  true)` in `PawnBags.lua`. The previously called container API does not exist
  in this installation. Its result is tri-state: nil means retry, including
  when Pawn has exhausted its quarter-second calculation budget.
- Forever Gold now uses that API, retries pending arrows after 0.3 seconds,
  skips stale/hidden buttons, honors both addons' switches, and observes
  `PawnResetBags` to refresh arrows after settings/equipment changes. The hook
  deliberately leaves Pawn's default bag integration registered for users who
  switch the Forever Gold bag replacement off during a session.
- The old Pawn test fabricated the missing API. Replaced it with the installed
  public contract and regression cases covering delayed results and settings.
- ForeverUI coalesces repeated protected-frame placement repairs during combat,
  reuses the recursion guard when replacing a placement, and logs deferred errors.
- Optional cast/buff frames no longer truncate iteration at a nil entry.
- Weapon enchants active at login get their bright border immediately.
- Close-button texture cleanup handles missing optional textures.
- Both test scenarios now raise on failure instead of merely printing FAILED
  while returning exit code zero.

### Verification and continuation

Tests run through the existing Lua 5.1 `lupa` environment used by Claude;
system Python does not have lupa installed. Test logs are in
`output/forever-gold-tests.log` and `output/forever-ui-tests.log`.
Final result: **852 Forever Gold checks and 79 Forever UI checks passed**.
`git diff --check` also passed (only the repository's existing line-ending
conversion warnings).

Installed and SHA-256 verified the five changed runtime files in
`C:/Program Files (x86)/World of Warcraft/_forever_/Interface/AddOns`:
`ForeverGold/BagUI.lua` and `ForeverUI/{Core,Combat,Auras,Windows}.lua`.
Original files and a hash manifest are saved under
`output/forever-ui-backups/2026-11-21-continuation/`.
No new runtime files were added; `/reload` loads these fixes for a running
client. No release, commit, upload or production website change was made.

These are offline client-mock tests, not proof of protected-frame behaviour or
appearance in the actual game. WoW was not running during initial discovery.
Next in-game checks: the reported ring's arrow, Pawn scale changes while bags
are open, no arrows for offline alts, pet casting, pre-existing weapon enchants,
move mode before/after combat, and the character/spellbook/profession windows.

The per-window art pass (character equipment slots/model backdrop, spellbook,
talents, professions) remains unfinished. Use the actual client frame sources
and screenshots rather than guessing child names or declaring the full UI done.

## 2026-11-21 â€” Edit Mode and character window first pass

- `EditMode.Enter` and `EditMode.Exit` now show/hide the addon's existing gold
  movement handles alongside native Edit Mode; native systems remain controlled
  by the game. Addon positions save immediately and are not included in the
  game's layout save/revert or per-layout profiles. `/fui move` still works.
- Existing equipment buttons gain transparent gold edge frames, leaving native
  item art, quality borders, tooltips, model and interaction intact.
- Offline ForeverUI and ForeverGold tests passed. Installed Mover.lua and
  Windows.lua with originals at `output/forever-ui-backups/2026-11-21-edit-mode`.
- Game was actively crafting; no live client interaction was performed. Check
  Edit Mode callbacks, movement, combat behaviour, equipment borders and native
  drag/drop in-game. Character-window visual redesign and remaining windows are
  still in progress.
