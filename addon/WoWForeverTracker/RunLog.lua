-- Per-run dungeon and raid log (1.9.25, 2026-12-03: "include boss loot and
-- drop chance too and even the drops each player got", "keep track of boss
-- loot rolls and who rolled what number and need/greed/pass and who won
-- it", plus gold, XP, reputation and quests per run).
--
-- The combat log (read by the tray app) has the fights but no loot, money
-- or quests, so this keeps one "session" per visit to an instance and the
-- website lays it over the matching combat-log run:
--
--   WFTSyncDB.runLog = { {
--     v = 1, instance = "Razorfen Downs", kind = "party" | "raid",
--     start = time(), last = time(), ended = time() | nil,
--     money = copper gained (looted, quest rewards, sold - not spent),
--     xp = experience gained, rep = { [faction] = gained },
--     quests = { { id =, name =, t = } },
--     durability = { start = %, now = % } (average over worn gear),
--     kills = { { name = encounter, t =, kill = true|false } },
--     drops = { { t =, item =, id =, q =, src = mob name, npc = id, boss = true|nil } },
--     rolls = { { t =, item =, id =, q =, picks = { [player] = "need"|"greed"|"de"|"pass" },
--                 rolls = { [player] = number }, winner = name | nil, allPassed = true|nil } },
--     got = { { t =, who =, item =, id =, q =, count = } },
--     roles = { { n = UnitName, f = name-realm, r = "TANK"|"HEALER"|"DAMAGER" } } (1.9.27),
--   }, ... }
--
-- Messages are matched with the client's own text templates (the LOOT_*
-- globals), so it works in any client language. Kept: the last RUNS_MAX
-- sessions, green-or-better items. Every game call is wrapped; a failure
-- skips that one thing and never breaks the addon.

local RUNS_MAX = 20
local SAME_RUN_GAP = 30 * 60 -- back inside the same place within this: same run
local LIST_MAX = 150
local MIN_QUALITY = 2 -- green

local frame = CreateFrame("Frame")
local current = nil -- the open session, or nil outside instances
local names = {} -- npc id -> name, from anything targeted or moused over
local lastMoney, lastXp, lastXpMax, lastLevel = nil, nil, nil, nil
local openRolls = {} -- item link -> roll entry, until someone wins it

local function secret(v)
    return type(issecretvalue) == "function" and issecretvalue(v) and true or false
end

local function try(fn, ...)
    if type(fn) ~= "function" then
        return nil
    end
    local r = { pcall(fn, ...) }
    if not r[1] then
        return nil
    end
    for i = 2, table.maxn(r) do
        if secret(r[i]) then
            return nil
        end
    end
    return select(2, unpack(r, 1, table.maxn(r)))
end

local function now()
    return try(time) or 0
end

local function db()
    WFTSyncDB = type(WFTSyncDB) == "table" and WFTSyncDB or {}
    WFTSyncDB.runLog = type(WFTSyncDB.runLog) == "table" and WFTSyncDB.runLog or {}
    return WFTSyncDB.runLog
end

local function push(list, entry)
    if #list < LIST_MAX then
        table.insert(list, entry)
    end
end

-- "Need Roll - %d for %s by %s" -> a Lua pattern with captures (same as
-- the main file's helper, which is a local there)
-- This client starts every roll message with a loot history link,
-- "|HlootHistory:%d|h[Loot]|h: Need Roll - %d for %s by %s". Its number
-- came out as the first capture and shifted the rest (2026-12-04: rolls
-- showed history numbers as player names and item names as rollers), so
-- the link is taken off both the format and the message.
local function stripHistory(s)
    return (s:gsub("^|HlootHistory:[^|]*|h.-|h:%s*", ""))
end

local PATTERNS = {}
local function pattern(name)
    if PATTERNS[name] == nil then
        local fmt = _G[name]
        if type(fmt) ~= "string" then
            PATTERNS[name] = false
        else
            fmt = stripHistory(fmt)
            local p = fmt:gsub("%%%d?%$?s", "\001")
            p = p:gsub("%%%d?%$?d", "\002")
            p = p:gsub("([%(%)%.%%%+%-%*%?%[%]%^%$])", "%%%1")
            p = p:gsub("\001", "(.+)")
            p = p:gsub("\002", "(%%d+)")
            PATTERNS[name] = "^" .. p .. "$"
        end
    end
    return PATTERNS[name] or nil
end

local function match(global, msg)
    local p = pattern(global)
    if not p then
        return nil
    end
    return stripHistory(msg):match(p)
end

-- Item link helpers. This client colours links "|cnIQ4:" (the quality
-- number); older ones "|cffa335ee".
local LINK_COLOR_QUALITY = { ["9d9d9d"] = 0, ffffff = 1, ["1eff00"] = 2, ["0070dd"] = 3, a335ee = 4, ff8000 = 5 }
local function quality(link)
    local iq = type(link) == "string" and link:match("|cnIQ(%d+):")
    if iq then
        return tonumber(iq)
    end
    local _, _, q = try(GetItemInfo, link)
    if type(q) == "number" then
        return q
    end
    local color = type(link) == "string" and link:match("|cff(%x%x%x%x%x%x)")
    return color and LINK_COLOR_QUALITY[color:lower()] or nil
end
local function itemName(link)
    return type(link) == "string" and (link:match("%[(.-)%]") or link) or nil
end
local function itemId(link)
    return type(link) == "string" and tonumber(link:match("item:(%d+)")) or nil
end

local function shortName(who)
    if type(who) ~= "string" then
        return nil
    end
    who = who:match("|h%[?([^%]|]+)%]?|h") or who
    return who:match("^([^-]+)") or who
end

local function myName()
    return try(UnitName, "player")
end

local function isMe(who)
    return who == (_G.YOU or "You") or who == myName()
end

local function npcIdOf(guid)
    if type(guid) ~= "string" then
        return nil
    end
    local kind, _, _, _, _, id = strsplit("-", guid)
    if kind == "Creature" or kind == "Vehicle" then
        return tonumber(id)
    end
    return nil
end

-- Remember the names of creatures we see, so a loot window's source
-- (a GUID) can be named
local function learn(unit)
    local guid = try(UnitGUID, unit)
    local id = npcIdOf(guid)
    if id then
        local n = try(UnitName, unit)
        if n then
            names[id] = n
        end
    end
end

-- Average durability of worn gear, in percent
local function durability()
    local cur, max = 0, 0
    for slot = 1, 18 do
        local c, m = try(GetInventoryItemDurability, slot)
        if type(c) == "number" and type(m) == "number" and m > 0 then
            cur, max = cur + c, max + m
        end
    end
    return max > 0 and math.floor(cur / max * 100 + 0.5) or nil
end

---------------------------------------------------------------- sessions

local function instanceNow()
    local name, kind = try(GetInstanceInfo)
    if name and (kind == "party" or kind == "raid") then
        return name, kind
    end
    return nil
end

local function closeSession()
    if current then
        current.ended = now()
        current.durability = current.durability or {}
        current.durability.now = durability() or current.durability.now
    end
    current = nil
end

local function openSession()
    local name, kind = instanceNow()
    if not name then
        closeSession()
        return
    end
    if current and current.instance == name then
        return
    end
    closeSession()
    local log = db()
    local t = now()
    -- Back in the same place soon after (a corpse run, a disconnect): the same run
    local last = log[#log]
    if last and last.instance == name and t - (last.last or 0) < SAME_RUN_GAP then
        current = last
        current.ended = nil
        return
    end
    current = {
        v = 1,
        instance = name,
        kind = kind,
        start = t,
        last = t,
        money = 0,
        xp = 0,
        rep = {},
        quests = {},
        durability = { start = durability() },
        kills = {},
        drops = {},
        rolls = {},
        got = {},
    }
    table.insert(log, current)
    while #log > RUNS_MAX do
        table.remove(log, 1)
    end
end

-- The role each group member picked (2026-12-04, "for roles you can just
-- track in game right, cause everyone has to pick a role when joining
-- dungeon group"). The combat log never says, so the site otherwise has to
-- guess from healing and damage taken. Kept per name, last role wins.
local ROLES = { TANK = true, HEALER = true, DAMAGER = true }
local function recordRoles()
    if not current or type(UnitGroupRolesAssigned) ~= "function" then
        return
    end
    local units = { "player" }
    local inRaid = try(IsInRaid)
    local count = try(GetNumGroupMembers) or 0
    for i = 1, math.min(count, 40) do
        units[#units + 1] = inRaid and ("raid" .. i) or (i <= 4 and ("party" .. i) or nil)
    end
    current.roles = current.roles or {}
    for _, unit in ipairs(units) do
        local role = try(UnitGroupRolesAssigned, unit)
        local name, realm = try(UnitName, unit)
        local level = try(UnitLevel, unit)
        level = (type(level) == "number" and level > 0) and level or nil
        if type(name) == "string" and name ~= "" and ROLES[role] then
            local full = try(GetUnitName, unit, true)
            if type(full) ~= "string" then
                full = (type(realm) == "string" and realm ~= "") and (name .. "-" .. realm) or name
            end
            local found = false
            for _, e in ipairs(current.roles) do
                if e.f == full then
                    e.r, e.l, found = role, level or e.l, true
                    break
                end
            end
            if not found and #current.roles < 40 then
                table.insert(current.roles, { n = name, f = full, r = role, l = level })
            end
        end
    end
end

local function openAndRecord()
    openSession()
    recordRoles()
end

local function touch()
    if current then
        current.last = now()
    end
end

---------------------------------------------------------------- loot

-- A loot window: every green-or-better item and where it came from. A
-- source named like a boss killed this run is marked as a boss drop.
local function onLootOpened()
    if not current then
        return
    end
    local n = try(GetNumLootItems) or 0
    for slot = 1, n do
        local link = try(GetLootSlotLink, slot)
        local q = quality(link)
        if link and q and q >= MIN_QUALITY then
            local guid = try(GetLootSourceInfo, slot)
            local id = npcIdOf(guid)
            local src = id and names[id] or nil
            local boss = nil
            for _, k in ipairs(current.kills) do
                if k.kill and src and k.name == src then
                    boss = true
                end
            end
            -- The same corpse can be opened twice (or by two people): once per item and corpse
            local dupe = false
            for _, d in ipairs(current.drops) do
                if d.guid == guid and d.id == itemId(link) then
                    dupe = true
                end
            end
            if not dupe then
                push(current.drops, {
                    t = now(),
                    item = itemName(link),
                    id = itemId(link),
                    q = q,
                    src = src,
                    npc = id,
                    boss = boss,
                    guid = guid,
                })
            end
        end
    end
    touch()
end

local function rollFor(link)
    local r = openRolls[link]
    if not r and current then
        r = { t = now(), item = itemName(link), id = itemId(link), q = quality(link), picks = {}, rolls = {} }
        openRolls[link] = r
        push(current.rolls, r)
    end
    return r
end

local function onRollStart(rollId)
    local link = try(GetLootRollItemLink, rollId)
    if link then
        rollFor(link)
    end
end

local PICKS = {
    LOOT_ROLL_NEED = "need", LOOT_ROLL_GREED = "greed", LOOT_ROLL_DISENCHANT = "de",
    LOOT_ROLL_PASSED = "pass", LOOT_ROLL_PASSED_AUTO = "pass", LOOT_ROLL_PASSED_AUTO_FEMALE = "pass",
}
local PICKS_SELF = {
    LOOT_ROLL_NEED_SELF = "need", LOOT_ROLL_GREED_SELF = "greed", LOOT_ROLL_DISENCHANT_SELF = "de",
    LOOT_ROLL_PASSED_SELF = "pass", LOOT_ROLL_PASSED_SELF_AUTO = "pass",
}
local ROLLED = { LOOT_ROLL_ROLLED_NEED = "need", LOOT_ROLL_ROLLED_GREED = "greed", LOOT_ROLL_ROLLED_DE = "de" }

local function onLootMessage(msg)
    if not current or type(msg) ~= "string" or secret(msg) then
        return
    end
    touch()
    -- "Itchi has selected Need for: [item]" / "Itchi passed on: [item]"
    for global, pick in pairs(PICKS) do
        local who, link = match(global, msg)
        if who and link then
            local r = rollFor(link)
            if r then
                r.picks[shortName(who)] = pick
            end
            return
        end
    end
    for global, pick in pairs(PICKS_SELF) do
        local link = match(global, msg)
        if link then
            local r = rollFor(link)
            if r and myName() then
                r.picks[myName()] = pick
            end
            return
        end
    end
    -- "Need Roll - 87 for [item] by Itchi"
    for global, pick in pairs(ROLLED) do
        local roll, link, who = match(global, msg)
        if roll and link and who then
            local r = rollFor(link)
            if r then
                local name = isMe(who) and myName() or shortName(who)
                r.rolls[name] = tonumber(roll)
                r.picks[name] = r.picks[name] or pick
            end
            return
        end
    end
    -- "Itchi won: [item]" / "You won: [item]" / "Everyone passed on: [item]"
    local who, link = match("LOOT_ROLL_WON", msg)
    if who and link then
        local r = rollFor(link)
        if r then
            r.winner = isMe(who) and myName() or shortName(who)
        end
        openRolls[link] = nil
        return
    end
    link = match("LOOT_ROLL_YOU_WON", msg)
    if link then
        local r = rollFor(link)
        if r then
            r.winner = myName()
        end
        openRolls[link] = nil
        return
    end
    link = match("LOOT_ROLL_ALL_PASSED", msg)
    if link then
        local r = rollFor(link)
        if r then
            r.allPassed = true
        end
        openRolls[link] = nil
        return
    end
    -- Who received what: "Itchi receives loot: [item]x2" / "You receive loot: [item]"
    local count
    who, link, count = match("LOOT_ITEM_MULTIPLE", msg)
    if not link then
        who, link = match("LOOT_ITEM", msg)
    end
    if not link then
        link, count = match("LOOT_ITEM_SELF_MULTIPLE", msg)
        if not link then
            link = match("LOOT_ITEM_SELF", msg)
        end
        who = link and myName() or nil
    end
    if who and link then
        local q = quality(link)
        if q and q >= MIN_QUALITY then
            push(current.got, {
                t = now(),
                who = isMe(who) and myName() or shortName(who),
                item = itemName(link),
                id = itemId(link),
                q = q,
                count = tonumber(count),
            })
        end
    end
end

---------------------------------------------------------------- money, xp, rep, quests

local function onMoney()
    local m = try(GetMoney)
    if current and type(m) == "number" and type(lastMoney) == "number" and m > lastMoney then
        current.money = (current.money or 0) + (m - lastMoney)
        touch()
    end
    lastMoney = m
end

local function onXp()
    local xp, max, level = try(UnitXP, "player"), try(UnitXPMax, "player"), try(UnitLevel, "player")
    if current and type(xp) == "number" and type(lastXp) == "number" then
        local gained
        if level and lastLevel and level > lastLevel then
            gained = (lastXpMax or 0) - lastXp + xp
        else
            gained = xp - lastXp
        end
        if gained > 0 then
            current.xp = (current.xp or 0) + gained
            touch()
        end
    end
    lastXp, lastXpMax, lastLevel = xp, max, level
end

-- "Reputation with Darnassus increased by 25."
local function onFaction(msg)
    if not current or type(msg) ~= "string" or secret(msg) then
        return
    end
    for _, global in ipairs({ "FACTION_STANDING_INCREASED", "FACTION_STANDING_INCREASED_GENERIC",
        "FACTION_STANDING_INCREASED_BONUS", "FACTION_STANDING_INCREASED_ACH_BONUS" }) do
        local a, b = match(global, msg)
        local faction = a and not tostring(a):match("^%d+$") and a or b
        local amount = tonumber(a) or tonumber(b)
        if faction and amount then
            current.rep[faction] = (current.rep[faction] or 0) + amount
            touch()
            return
        end
    end
end

local function onQuestTurnedIn(questId)
    if not current then
        return
    end
    local title
    if type(C_QuestLog) == "table" then
        title = try(C_QuestLog.GetTitleForQuestID, questId) or try(C_QuestLog.GetQuestInfo, questId)
    end
    title = title or try(GetTitleText)
    push(current.quests, { id = questId, name = title, t = now() })
    touch()
end

local function onEncounterEnd(_, name, _, _, success)
    if current and type(name) == "string" then
        push(current.kills, { name = name, t = now(), kill = success == 1 or success == true })
        touch()
    end
end

---------------------------------------------------------------- events

local EVENTS = {
    "PLAYER_ENTERING_WORLD", "ZONE_CHANGED_NEW_AREA", "PLAYER_LOGOUT",
    "LOOT_OPENED", "START_LOOT_ROLL", "CHAT_MSG_LOOT",
    "PLAYER_MONEY", "PLAYER_XP_UPDATE", "PLAYER_LEVEL_UP", "CHAT_MSG_COMBAT_FACTION_CHANGE",
    "QUEST_TURNED_IN", "ENCOUNTER_END", "PLAYER_TARGET_CHANGED", "UPDATE_MOUSEOVER_UNIT", "NAME_PLATE_UNIT_ADDED",
    "GROUP_ROSTER_UPDATE", "PLAYER_ROLES_ASSIGNED",
}
for _, ev in ipairs(EVENTS) do
    pcall(frame.RegisterEvent, frame, ev)
end

frame:SetScript("OnEvent", function(_, event, ...)
    local ok = pcall(function(...)
        if event == "PLAYER_ENTERING_WORLD" or event == "ZONE_CHANGED_NEW_AREA" then
            lastMoney = try(GetMoney)
            lastXp, lastXpMax, lastLevel = try(UnitXP, "player"), try(UnitXPMax, "player"), try(UnitLevel, "player")
            openAndRecord()
        elseif event == "GROUP_ROSTER_UPDATE" or event == "PLAYER_ROLES_ASSIGNED" then
            recordRoles()
        elseif event == "PLAYER_LOGOUT" then
            if current then
                current.durability = current.durability or {}
                current.durability.now = durability() or current.durability.now
            end
        elseif event == "LOOT_OPENED" then
            onLootOpened()
        elseif event == "START_LOOT_ROLL" then
            onRollStart(...)
        elseif event == "CHAT_MSG_LOOT" then
            onLootMessage((...))
        elseif event == "PLAYER_MONEY" then
            onMoney()
        elseif event == "PLAYER_XP_UPDATE" or event == "PLAYER_LEVEL_UP" then
            onXp()
        elseif event == "CHAT_MSG_COMBAT_FACTION_CHANGE" then
            onFaction((...))
        elseif event == "QUEST_TURNED_IN" then
            onQuestTurnedIn((...))
        elseif event == "ENCOUNTER_END" then
            onEncounterEnd(...)
            recordRoles()
        elseif event == "PLAYER_TARGET_CHANGED" then
            learn("target")
        elseif event == "UPDATE_MOUSEOVER_UNIT" then
            learn("mouseover")
        elseif event == "NAME_PLATE_UNIT_ADDED" then
            learn((...))
        end
    end, ...)
    if not ok then
        -- One bad event never stops the rest
        return
    end
end)
