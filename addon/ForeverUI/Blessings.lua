-- Paladin blessings (2026-11-26, "I am incredibly impressed by ... pallypower.
-- I want versions of these that are themed like my ui and integrated" and
-- "can our pally power clone be better though like account for class specs?
-- so like a survival hunter would be melee and probably want might or kings").
--
-- Our own module, written from scratch (PallyPower's licence doesn't allow
-- reusing it). What it does:
--   * Works out each group member's role (tank, melee, ranged, caster,
--     healer) from their talents - shared by everyone running Forever UI -
--     else the group role the game gives, else their class. A role can be
--     set by hand in the window.
--   * Plans which paladin gives which blessing to each class, by the role
--     most of that class plays, and gives anyone whose role differs (the
--     Survival hunter, the Protection warrior who must never get
--     Salvation) a single blessing that suits them instead.
--   * Paladins running Forever UI share what they know, their roles and
--     any assignment changed by hand, so everyone sees the same plan.
--   * A bar laid out like PallyPower's (2026-11-26, "replicate design of
--     pallypower, so aura on top, then can remove seals, and just have an
--     apply blessing button you can keep clicking and it will go down the
--     list below"): your aura on top (click casts it, right-click picks
--     another), then Apply blessing - each click casts the next blessing
--     needed, down the list - then one row per class and per exception:
--     left-click casts your Greater blessing on that class (the single one
--     before you have it), right-click the single one on whoever needs it.
--     Casting is always your click; nothing is cast automatically.
local _, ns = ...
local B = {}
ns.Blessings = B

B.PREFIX = "FUIBless"
B.CLASSES = { "WARRIOR", "PALADIN", "HUNTER", "ROGUE", "PRIEST", "SHAMAN", "MAGE", "WARLOCK", "DRUID" }
B.ROLES = { "tank", "melee", "ranged", "caster", "healer" }
B.ROLE_LABEL = { tank = "Tank", melee = "Melee", ranged = "Ranged", caster = "Caster", healer = "Healer" }

-- Every rank of each blessing (this server's trainer data), and the Greater
-- ones. Seeing any of them on someone means that blessing is there.
B.FAMILIES = {
    might = { label = "Might", ids = { 19740, 19834, 19835, 19836, 19837, 19838, 25291 }, greater = { 25782, 25916 } },
    wisdom = { label = "Wisdom", ids = { 19742, 19850, 19852, 19853, 19854, 25290 }, greater = { 25894, 25918 } },
    kings = { label = "Kings", ids = { 20217 }, greater = { 25898 } },
    salvation = { label = "Salvation", ids = { 1038 }, greater = { 25895 } },
    light = { label = "Light", ids = { 19977, 19978, 19979 }, greater = { 25890 } },
    sanctuary = { label = "Sanctuary", ids = { 20911, 20912, 20913, 20914 }, greater = { 25899 } },
}
B.ORDER = { "might", "wisdom", "kings", "salvation", "light", "sanctuary" }

-- Paladin auras (this server's trainer data), in the order the plan hands
-- them out: one aura per paladin, as auras of the same kind don't stack.
B.AURAS = {
    devotion = { label = "Devotion", ids = { 465, 10290, 643, 10291, 1032, 10292, 10293 } },
    retribution = { label = "Retribution", ids = { 7294, 10298, 10299, 10300, 10301 } },
    concentration = { label = "Concentration", ids = { 19746 } },
    fire = { label = "Fire Resistance", ids = { 19891, 19899, 19900 } },
    frost = { label = "Frost Resistance", ids = { 19888, 19897, 19898 } },
    shadow = { label = "Shadow Resistance", ids = { 19876, 19895, 19896 } },
}
B.AURA_ORDER = { "devotion", "retribution", "concentration", "fire", "frost", "shadow" }
-- What a paladin's own role reaches for first.
B.AURA_PREFS = {
    tank = { "devotion", "retribution", "concentration" },
    melee = { "retribution", "devotion", "concentration" },
    healer = { "concentration", "devotion", "retribution" },
}
B.AURA_BY_ID = {}
for key, aura in pairs(B.AURAS) do
    for _, id in ipairs(aura.ids) do B.AURA_BY_ID[id] = key end
end
B.BY_ID = {}
for key, fam in pairs(B.FAMILIES) do
    for _, id in ipairs(fam.ids) do B.BY_ID[id] = key end
    for _, id in ipairs(fam.greater) do B.BY_ID[id] = key end
end

-- What each role wants, best first. Tanks never get Salvation (it lowers
-- their threat).
B.PREFS = {
    tank = { "kings", "might", "sanctuary", "light", "wisdom" },
    melee = { "might", "kings", "salvation", "light", "wisdom" },
    ranged = { "kings", "wisdom", "salvation", "might", "light" },
    caster = { "wisdom", "kings", "salvation", "light" },
    healer = { "wisdom", "kings", "salvation", "light" },
}

-- Talent trees in the game's order, and the role each one plays.
B.TREE_ROLES = {
    WARRIOR = { "melee", "melee", "tank" },
    PALADIN = { "healer", "tank", "melee" },
    HUNTER = { "ranged", "ranged", "melee" },
    ROGUE = { "melee", "melee", "melee" },
    PRIEST = { "healer", "healer", "caster" },
    SHAMAN = { "caster", "melee", "healer" },
    MAGE = { "caster", "caster", "caster" },
    WARLOCK = { "caster", "caster", "caster" },
    DRUID = { "caster", "melee", "healer" },
}
-- Before any talent points
B.CLASS_ROLE = { WARRIOR = "melee", PALADIN = "melee", HUNTER = "ranged", ROGUE = "melee", PRIEST = "healer",
    SHAMAN = "caster", MAGE = "caster", WARLOCK = "caster", DRUID = "caster" }

local function safe(fn, ...)
    if type(fn) ~= "function" then return false end
    return pcall(fn, ...)
end

-- Plain names: "Itchi-Realm" and "Itchi" are the same person here.
function B.Short(name)
    if type(name) ~= "string" or ns.Secret(name) then return nil end
    return name:match("^([^-]+)") or name
end

local myNameCache
local function unitName(unit)
    local ok, name = safe(UnitName, unit)
    local short = ok and B.Short(name) or nil
    -- Your own name can't change: if the game blanks it for a moment, the
    -- bar mustn't take you for another paladin (who'd get Devotion).
    if unit == "player" then
        if type(short) == "string" and short ~= "" then myNameCache = short end
        return myNameCache
    end
    return short
end

local function unitClass(unit)
    local ok, _, class = safe(UnitClass, unit)
    if ok and type(class) == "string" and not ns.Secret(class) then return class end
end

----------------------------------------------------------------------
-- Saved state: per character, and this group's plan
----------------------------------------------------------------------

function B.DB()
    ns.db.blessings = type(ns.db.blessings) == "table" and ns.db.blessings or {}
    local d = ns.db.blessings
    d.roleSet = type(d.roleSet) == "table" and d.roleSet or {} -- name -> role picked by hand
    return d
end

-- The live plan. Not saved: it's rebuilt from the group each session.
B.state = {
    known = {},      -- paladin -> { families = {key=true}, greater = bool, addon = bool }
    roles = {},      -- name -> role (as each Forever UI player says)
    manual = {},     -- paladin -> CLASS -> family, set by hand (overrides the plan)
    manualOver = {}, -- paladin -> member -> family or false (cleared)
    manualAura = {}, -- paladin -> aura, set by hand
}

----------------------------------------------------------------------
-- Roles
----------------------------------------------------------------------

-- Your own role from your talents: the tree with the most points. A druid
-- or warrior the group marks as tank is a tank.
function B.OwnRole()
    local class = unitClass("player")
    if not class then return nil end
    local trees = B.TREE_ROLES[class]
    local role = B.CLASS_ROLE[class]
    if trees and type(GetTalentTabInfo) == "function" then
        local best, bestPoints = nil, 0
        for i = 1, 3 do
            local ok, first, _, third, _, fifth = pcall(GetTalentTabInfo, i)
            if not ok then break end
            local points = type(first) == "string" and tonumber(third) or tonumber(fifth) or 0
            if points > bestPoints then best, bestPoints = i, points end
        end
        if best then role = trees[best] end
    end
    if type(UnitGroupRolesAssigned) == "function" then
        local ok, assigned = pcall(UnitGroupRolesAssigned, "player")
        if ok and assigned == "TANK" and (class == "DRUID" or class == "WARRIOR" or class == "PALADIN") then role = "tank" end
    end
    return role
end

-- Anyone's role: picked by hand, else what their Forever UI says, else the
-- game's group role, else their class.
function B.RoleOf(name, class, unit)
    local set = B.DB().roleSet[name]
    if set and B.PREFS[set] then return set, "set" end
    -- Yourself: straight from your talents (solo nobody announces it).
    if name and name == unitName("player") then return B.OwnRole(), "talents" end
    local said = B.state.roles[name]
    if said and B.PREFS[said] then return said, "addon" end
    if unit and type(UnitGroupRolesAssigned) == "function" then
        local ok, assigned = pcall(UnitGroupRolesAssigned, unit)
        if ok and assigned == "TANK" then return "tank", "group" end
        if ok and assigned == "HEALER" then return "healer", "group" end
    end
    return B.CLASS_ROLE[class] or "melee", "class"
end

----------------------------------------------------------------------
-- The group
----------------------------------------------------------------------

function B.Units()
    local units = {}
    local okR, raid = safe(IsInRaid)
    local okN, n = safe(GetNumGroupMembers)
    n = okN and tonumber(n) or 0
    if okR and raid and n > 0 then
        for i = 1, n do units[#units + 1] = "raid" .. i end
    else
        units[1] = "player"
        for i = 1, math.max(0, n - 1) do units[#units + 1] = "party" .. i end
    end
    return units
end

-- Everyone in the group: name, class, role, unit.
function B.Members()
    local list = {}
    for _, unit in ipairs(B.Units()) do
        local okE, exists = safe(UnitExists, unit)
        local name, class = unitName(unit), unitClass(unit)
        if (not okE or exists) and name and class then
            local role, source = B.RoleOf(name, class, unit)
            list[#list + 1] = { name = name, class = class, role = role, roleSource = source, unit = unit }
        end
    end
    -- You're always in your own group: a list without you is a blip, so
    -- the last good list stands in.
    local me, hasMe = unitName("player"), false
    for _, m in ipairs(list) do if m.name == me then hasMe = true; break end end
    if hasMe or not B.lastMembers then B.lastMembers = list end
    return B.lastMembers
end

-- Paladins in the group, sorted by name so every copy of the plan agrees.
-- One without Forever UI is assumed to know Might, Wisdom and Kings.
function B.Paladins(members)
    local list = {}
    for _, m in ipairs(members) do
        if m.class == "PALADIN" then
            -- Your own spells come straight from your spellbook (solo there
            -- are no addon messages to learn them from).
            local k = (m.name == unitName("player") and B.Mine()) or B.state.known[m.name]
            list[#list + 1] = {
                name = m.name,
                families = k and k.families or { might = true, wisdom = true, kings = true },
                auras = k and k.auras or { devotion = true, retribution = true },
                role = B.RoleOf(m.name, "PALADIN", m.unit),
                symbols = m.name == unitName("player") and B.Symbols() or (k and k.symbols),
                greater = k and k.greater or false,
                addon = k ~= nil,
            }
        end
    end
    table.sort(list, function(a, b) return a.name < b.name end)
    return list
end

----------------------------------------------------------------------
-- The plan
----------------------------------------------------------------------

-- Gives each paladin one blessing for a set of people who want `prefs`,
-- best first. Returns paladin -> family. The rarer a paladin's blessings,
-- the later they're picked, so a lone Kings paladin isn't spent on Might.
local function share(paladins, prefs, taken)
    local out, used = {}, {}
    for k in pairs(taken or {}) do used[k] = true end
    for _, fam in ipairs(prefs) do
        if not used[fam] then
            local pick, pickCount
            for _, p in ipairs(paladins) do
                if not out[p.name] and p.families[fam] then
                    local count = 0
                    for _ in pairs(p.families) do count = count + 1 end
                    if not pick or count < pickCount then pick, pickCount = p, count end
                end
            end
            if pick then out[pick.name] = fam; used[fam] = true end
        end
    end
    return out
end

-- The role most of a class plays; a tie goes to the class's usual role.
local function mostCommonRole(list, class)
    local counts, best = {}, nil
    for _, m in ipairs(list) do counts[m.role] = (counts[m.role] or 0) + 1 end
    best = counts[B.CLASS_ROLE[class]] and B.CLASS_ROLE[class] or nil
    for _, role in ipairs(B.ROLES) do
        if counts[role] and (not best or counts[role] > counts[best]) then best = role end
    end
    return best
end

-- The whole plan for a group:
--   classes[CLASS] = { role, give = { paladin -> family } }
--   overrides[paladin][member] = family  (single blessings for exceptions)
-- Hand-set assignments (B.state.manual / manualOver) win over the plan.
function B.Plan(members, paladins)
    local byClass = {}
    for _, m in ipairs(members) do
        byClass[m.class] = byClass[m.class] or {}
        table.insert(byClass[m.class], m)
    end
    local plan = { classes = {}, overrides = {}, auras = {} }
    -- Auras: each paladin the one their role wants most that nobody has
    -- yet, then the rest down the list.
    local usedAura = {}
    for _, p in ipairs(paladins) do
        local set = B.state.manualAura[p.name]
        if set and (p.auras or {})[set] then plan.auras[p.name] = set; usedAura[set] = true end
    end
    for pass = 1, 2 do
        for _, p in ipairs(paladins) do
            if not plan.auras[p.name] then
                local list = pass == 1 and (B.AURA_PREFS[p.role] or B.AURA_PREFS.melee) or B.AURA_ORDER
                for _, key in ipairs(list) do
                    if (p.auras or {})[key] and not usedAura[key] then
                        plan.auras[p.name] = key; usedAura[key] = true; break
                    end
                end
            end
        end
    end
    for _, p in ipairs(paladins) do plan.overrides[p.name] = {} end
    -- Every class gets a plan, in the group or not, like PallyPower's grid
    -- (2026-11-26: "auto assign doesnt work" - solo, every column stayed
    -- empty). Classes nobody plays use their usual role; they get no bar row.
    for _, class in ipairs(B.CLASSES) do
        local list = byClass[class] or {}
        local role = mostCommonRole(list, class) or B.CLASS_ROLE[class] or "melee"
        local give = share(paladins, B.PREFS[role] or B.PREFS.melee)
        for _, p in ipairs(paladins) do
            local set = B.state.manual[p.name] and B.state.manual[p.name][class]
            if set ~= nil then give[p.name] = set or nil end
        end
        plan.classes[class] = { role = role, give = give, members = list }
        -- Exceptions: anyone whose role wants a different set of blessings.
        for _, m in ipairs(list) do
            local prefs = B.PREFS[m.role] or B.PREFS.melee
            local wanted = share(paladins, prefs)
            local wantedSet = {}
            for _, fam in pairs(wanted) do wantedSet[fam] = true end
            local keep = {}
            for name, fam in pairs(give) do
                if wantedSet[fam] then keep[fam] = true end
            end
            -- Paladins whose class blessing this member doesn't want hand
            -- them one they do, if they know one that isn't covered yet.
            local fix = {}
            for _, p in ipairs(paladins) do
                local fam = give[p.name]
                if fam and not wantedSet[fam] then fix[#fix + 1] = p end
            end
            if #fix > 0 then
                local more = share(fix, prefs, keep)
                for _, p in ipairs(fix) do
                    if more[p.name] then plan.overrides[p.name][m.name] = more[p.name] end
                end
            end
            for _, p in ipairs(paladins) do
                local set = B.state.manualOver[p.name] and B.state.manualOver[p.name][m.name]
                if set ~= nil then plan.overrides[p.name][m.name] = set or nil end
            end
        end
    end
    return plan
end

----------------------------------------------------------------------
-- What's on whom
----------------------------------------------------------------------

-- family -> expiry time (0 = no timer) of the blessings on a unit; nil
-- when the game won't say right now.
function B.BlessingsOn(unit)
    if not (C_UnitAuras and type(C_UnitAuras.GetAuraDataByIndex) == "function") then return nil end
    local out = {}
    for i = 1, 40 do
        local ok, aura = pcall(C_UnitAuras.GetAuraDataByIndex, unit, i, "HELPFUL")
        if not ok or ns.Secret(aura) then return nil end
        if type(aura) ~= "table" then break end
        local id = aura.spellId
        if ns.Secret(id) then return nil end
        local fam = B.BY_ID[id]
        if fam then
            local expiry = aura.expirationTime
            out[fam] = (not ns.Secret(expiry) and type(expiry) == "number") and expiry or 0
        end
    end
    return out
end

local function spellName(id)
    if C_Spell and type(C_Spell.GetSpellName) == "function" then
        local ok, name = pcall(C_Spell.GetSpellName, id)
        if ok and type(name) == "string" and not ns.Secret(name) then return name end
    end
    if type(GetSpellInfo) == "function" then
        local ok, name = pcall(GetSpellInfo, id)
        if ok and type(name) == "string" and not ns.Secret(name) then return name end
    end
end

local spellNameOf = spellName

-- 2026-12-01: "sometimes my pallypower randomly goes red and changed to
-- devotion aura nad like seal of righteousness for a second or two". Now and
-- then the game answers nothing for a second (spells, icons, auras), and the
-- bar showed that as no aura, a stand-in seal icon and red. Each of these
-- now keeps the last good answer through a blip.
local iconCache = {}
local function spellIcon(id)
    if C_Spell and type(C_Spell.GetSpellTexture) == "function" then
        local ok, tex = pcall(C_Spell.GetSpellTexture, id)
        if ok and tex and not ns.Secret(tex) then iconCache[id] = tex; return tex end
    end
    return iconCache[id] or "Interface\\Icons\\Spell_Holy_SealOfMight"
end
B.SpellIcon = spellIcon

-- What you know: { families = {key=true}, greater = bool }
function B.Mine()
    local families, greater, auras = {}, false, {}
    for key, aura in pairs(B.AURAS) do
        for _, id in ipairs(aura.ids) do
            if ns.SpellKnown(id) then auras[key] = true; break end
        end
    end
    for key, fam in pairs(B.FAMILIES) do
        for _, id in ipairs(fam.ids) do
            if ns.SpellKnown(id) then families[key] = true; break end
        end
        for _, id in ipairs(fam.greater) do
            if ns.SpellKnown(id) then families[key] = true; greater = true; break end
        end
    end
    local mine = { families = families, greater = greater, auras = auras }
    -- Every paladin knows something, so knowing nothing is a blip; and spells
    -- can't change mid-fight. Either way, keep the last good answer.
    local okC, combat = safe(InCombatLockdown)
    local any = next(families) ~= nil or next(auras) ~= nil
    if B.mineCache and (not any or (okC and combat)) then return B.mineCache end
    if any then B.mineCache = mine end
    return mine
end

-- The aura's name to cast (best rank), and whether it's on you now.
function B.AuraName(key)
    local aura = B.AURAS[key]
    return aura and spellNameOf(aura.ids[1])
end

function B.AuraActive(key)
    if not (C_UnitAuras and type(C_UnitAuras.GetAuraDataByIndex) == "function") then return nil end
    for i = 1, 40 do
        local ok, aura = pcall(C_UnitAuras.GetAuraDataByIndex, "player", i, "HELPFUL")
        if not ok or ns.Secret(aura) then return nil end
        if type(aura) ~= "table" then return false end
        local id = aura.spellId
        if ns.Secret(id) then return nil end
        if B.AURA_BY_ID[id] == key then return true end
    end
    return false
end

-- The names to cast: { single, greater }. Casting by name uses your best rank.
function B.CastNames(fam)
    local f = B.FAMILIES[fam]
    if not f then return nil end
    local single = spellName(f.ids[1])
    local greater
    for _, id in ipairs(f.greater) do
        if ns.SpellKnown(id) then greater = spellName(f.greater[1]); break end
    end
    return single, greater
end

----------------------------------------------------------------------
-- Talking to the group
----------------------------------------------------------------------

local function channel()
    local okR, raid = safe(IsInRaid)
    if okR and raid then return "RAID" end
    local okN, n = safe(GetNumGroupMembers)
    if okN and (tonumber(n) or 0) > 0 then return "PARTY" end
end

function B.Send(msg)
    local ch = channel()
    if not ch or not (C_ChatInfo and type(C_ChatInfo.SendAddonMessage) == "function") then return false end
    return (pcall(C_ChatInfo.SendAddonMessage, B.PREFIX, msg, ch))
end

-- Who you are to the group: your role, and (paladins) what you can cast.
function B.Announce()
    local role = B.OwnRole()
    if role then B.Send("R|" .. role) end
    if unitClass("player") == "PALADIN" then
        local mine = B.Mine()
        local list = {}
        for _, key in ipairs(B.ORDER) do if mine.families[key] then list[#list + 1] = key end end
        local auras = {}
        for _, key in ipairs(B.AURA_ORDER) do if mine.auras[key] then auras[#auras + 1] = key end end
        B.Send("K|" .. table.concat(list, ",") .. "|" .. (mine.greater and "g" or "") .. "|" .. table.concat(auras, ",")
            .. "|" .. (B.Symbols() or ""))
    end
end

-- One addon message from `sender`.
function B.Receive(msg, sender)
    sender = B.Short(sender)
    if type(msg) ~= "string" or ns.Secret(msg) or not sender then return end
    local kind, a, b, c, d = msg:match("^(%a)|?([^|]*)|?([^|]*)|?([^|]*)|?([^|]*)$")
    local st = B.state
    if kind == "H" then
        if sender ~= unitName("player") then B.Announce() end
    elseif kind == "R" and B.PREFS[a] then
        st.roles[sender] = a
    elseif kind == "K" then
        local families = {}
        for key in (a or ""):gmatch("[^,]+") do
            if B.FAMILIES[key] then families[key] = true end
        end
        local auras = {}
        for key in (c or ""):gmatch("[^,]+") do
            if B.AURAS[key] then auras[key] = true end
        end
        st.known[sender] = { families = families, greater = b == "g", auras = next(auras) and auras or nil,
            symbols = tonumber(d) }
    elseif kind == "M" and a ~= "" and B.CLASS_ROLE[b] then
        st.manual[a] = st.manual[a] or {}
        st.manual[a][b] = B.FAMILIES[c] and c or false
    elseif kind == "O" and a ~= "" and b ~= "" then
        st.manualOver[a] = st.manualOver[a] or {}
        st.manualOver[a][b] = B.FAMILIES[c] and c or false
    elseif kind == "U" and a ~= "" then
        st.manualAura[a] = B.AURAS[b] and b or nil
    elseif kind == "C" then
        B.ClearAll(true)
    elseif kind == "A" then
        st.manual, st.manualOver, st.manualAura = {}, {}, {}
    else
        return
    end
    B.Changed()
end

----------------------------------------------------------------------
-- Changing the plan by hand (the window)
----------------------------------------------------------------------

-- The next blessing `paladin` knows after `current` (nil = none).
function B.Cycle(paladin, current, back)
    local list = { false }
    for _, key in ipairs(B.ORDER) do
        if paladin.families[key] then list[#list + 1] = key end
    end
    local at = 1
    for i, v in ipairs(list) do if v == (current or false) then at = i end end
    at = at + (back and -1 or 1)
    if at < 1 then at = #list elseif at > #list then at = 1 end
    return list[at]
end

function B.SetClass(paladin, class, fam)
    B.state.manual[paladin] = B.state.manual[paladin] or {}
    B.state.manual[paladin][class] = fam or false
    B.Send("M|" .. paladin .. "|" .. class .. "|" .. (fam or "-"))
    B.Changed()
end

function B.SetOverride(paladin, member, fam)
    B.state.manualOver[paladin] = B.state.manualOver[paladin] or {}
    B.state.manualOver[paladin][member] = fam or false
    B.Send("O|" .. paladin .. "|" .. member .. "|" .. (fam or "-"))
    B.Changed()
end

-- The next aura `paladin` knows after `current`.
function B.CycleAura(paladin, current, back)
    local list = {}
    for _, key in ipairs(B.AURA_ORDER) do
        if (paladin.auras or {})[key] then list[#list + 1] = key end
    end
    if #list == 0 then return nil end
    local at = 0
    for i, v in ipairs(list) do if v == current then at = i end end
    at = at + (back and -1 or 1)
    if at < 1 then at = #list elseif at > #list then at = 1 end
    return list[at]
end

function B.SetAura(paladin, aura)
    B.state.manualAura[paladin] = aura
    B.Send("U|" .. paladin .. "|" .. (aura or "-"))
    B.Changed()
end

-- Symbols of Kings in your bags (Greater blessings use one each).
B.SYMBOL = 21177
function B.Symbols()
    local fn = (C_Item and C_Item.GetItemCount) or GetItemCount
    if type(fn) ~= "function" then return nil end
    local ok, n = pcall(fn, B.SYMBOL)
    if ok and not ns.Secret(n) and type(n) == "number" then return n end
end

-- Clear: every paladin gives nothing to every class until set again.
function B.ClearAll(fromGroup)
    local st = B.state
    st.manual, st.manualOver = {}, {}
    for _, p in ipairs(B.Paladins(B.Members())) do
        st.manual[p.name] = {}
        for _, class in ipairs(B.CLASSES) do st.manual[p.name][class] = false end
    end
    if not fromGroup then B.Send("C") end
    B.Changed()
end

function B.AutoAssign()
    B.state.manual, B.state.manualOver, B.state.manualAura = {}, {}, {}
    B.Send("A")
    B.Changed()
end

-- A role picked by hand (nil = automatic). Kept per character name.
function B.SetRole(name, role)
    B.DB().roleSet[name] = B.PREFS[role] and role or nil
    B.Changed()
end

----------------------------------------------------------------------
-- The bar: your buttons
----------------------------------------------------------------------

-- Icon-only squares (2026-11-27: "shrink this and remove text, icons are
-- enough"). Names live in the tooltips; colour shows the state.
-- 2026-11-27: "make the pallypower bar longer like actual pallypower so I
-- can see the colour properly" - wide bars, icon at the left, the
-- count/timer inside at the right, the red/green across the whole bar.
local ROW_W, ROW_H, MAX_ROWS = 96, 24, 20
B.ROW_W, B.ROW_H = ROW_W, ROW_H

local function fmtTime(left)
    if not left or left <= 0 then return "" end
    if left >= 60 then return math.ceil(left / 60) .. "m" end
    return math.ceil(left) .. "s"
end

local function classColor(class)
    local c = RAID_CLASS_COLORS and RAID_CLASS_COLORS[class]
    if c then return c.r, c.g, c.b end
    return ns.C.text[1], ns.C.text[2], ns.C.text[3]
end

local function className(class)
    local names = LOCALIZED_CLASS_NAMES_MALE
    return names and names[class] or (class:sub(1, 1) .. class:sub(2):lower())
end
B.ClassName = className

-- Your rows: one per class you bless, one per exception. Each: what to
-- cast, on whom, and how it stands.
function B.MyRows(plan, me, now)
    local rows = {}
    if not plan or not me then return rows end
    local mine = plan.overrides[me] or {}
    local exceptions = {}
    for class, c in pairs(plan.classes) do
        local fam = c.give[me]
        if fam then
            -- The button aims at the first one missing it, else whoever's
            -- runs out first.
            local missing, total, soonest, needs, soonestUnit = 0, 0, nil, nil, nil
            -- Each person in the row, for its pop-out (B.ShowPeople).
            local people = {}
            for _, m in ipairs(c.members) do
                if not mine[m.name] then
                    total = total + 1
                    local on = B.BlessingsOn(m.unit)
                    local expiry = on and on[fam]
                    people[#people + 1] = { name = m.name, class = m.class, unit = m.unit,
                        missing = (on and not expiry) and true or false,
                        left = (expiry and expiry > 0) and (expiry - now) or nil }
                    if on and not expiry then
                        missing = missing + 1
                        needs = needs or m.unit
                    elseif expiry and expiry > 0 and (not soonest or expiry < soonest) then
                        soonest, soonestUnit = expiry, m.unit
                    end
                end
            end
            table.sort(people, function(a, b) return a.name < b.name end)
            local target = needs or soonestUnit
            if total > 0 then
                rows[#rows + 1] = { kind = "class", class = class, fam = fam, missing = missing, total = total,
                    left = soonest and (soonest - now) or nil, unit = target or (c.members[1] and c.members[1].unit),
                    people = people }
            end
        end
        for _, m in ipairs(c.members) do
            if mine[m.name] then exceptions[#exceptions + 1] = { m = m, fam = mine[m.name] } end
        end
    end
    table.sort(rows, function(a, b) return a.class < b.class end)
    table.sort(exceptions, function(a, b) return a.m.name < b.m.name end)
    for _, e in ipairs(exceptions) do
        local on = B.BlessingsOn(e.m.unit)
        local expiry = on and on[e.fam]
        rows[#rows + 1] = { kind = "member", class = e.m.class, name = e.m.name, role = e.m.role, fam = e.fam,
            missing = (on and not expiry) and 1 or 0, total = 1,
            left = (expiry and expiry > 0) and (expiry - now) or nil, unit = e.m.unit }
    end
    return rows
end

local function makeRow(parent, i)
    local r = CreateFrame("Button", "ForeverUIBlessingRow" .. i, parent, "SecureActionButtonTemplate")
    r:SetSize(ROW_W, ROW_H)
    -- Below the aura and Apply blessing buttons.
    r:SetPoint("TOPLEFT", parent, "TOPLEFT", 0, -(i + 1) * (ROW_H + 2))
    r:RegisterForClicks("AnyUp")
    r:SetAttribute("useOnKeyDown", false)
    r:SetAttribute("checkselfcast", false)
    ns.Panel(r)
    -- PallyPower-style status colour behind the row (B.Tint).
    r.tint = r:CreateTexture(nil, "BACKGROUND", nil, -6)
    r.tint:SetPoint("TOPLEFT", 1, -1)
    r.tint:SetPoint("BOTTOMRIGHT", -1, 1)
    r.tint:SetColorTexture(0, 0, 0, 0)
    r.icon = r:CreateTexture(nil, "ARTWORK")
    r.icon:SetSize(ROW_H - 6, ROW_H - 6)
    r.icon:SetPoint("LEFT", 3, 0)
    -- Kept for the tooltips and tests, never shown.
    r.label = ns.Text(r, 10)
    r.label:SetPoint("CENTER")
    r.label:Hide()
    -- Count/timer inside the bar at the right (missing "2/5" or "54m"),
    -- outlined so it reads over the colour.
    r.count = ns.Text(r, 11, ns.C.text, "OVERLAY")
    local face = r.count:GetFont()
    if face then r.count:SetFont(face, 11, "OUTLINE") end
    r.count:SetPoint("RIGHT", r, "RIGHT", -5, 0)
    r.count:SetJustifyH("RIGHT")
    -- Class colour under the icon, so a row says who it's for.
    r.stripe = r:CreateTexture(nil, "OVERLAY")
    r.stripe:SetPoint("BOTTOMLEFT", r.icon, "BOTTOMLEFT", 0, -2)
    r.stripe:SetPoint("BOTTOMRIGHT", r.icon, "BOTTOMRIGHT", 0, -2)
    r.stripe:SetHeight(2)
    r.stripe:Hide()
    r:SetScript("OnEnter", function(self)
        local row = self.row
        if not row or not GameTooltip then return end
        GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
        local fam = B.FAMILIES[row.fam]
        if row.kind == "class" then
            GameTooltip:AddLine("Blessing of " .. fam.label .. " - " .. className(row.class) .. "s")
            GameTooltip:AddLine((row.total - row.missing) .. " of " .. row.total .. " have it", 1, 1, 1)
            GameTooltip:AddLine("Left-click: Greater blessing on the class (single if you don't have it yet)", 0.7, 0.7, 0.7)
            GameTooltip:AddLine("Right-click: single blessing on whoever needs it", 0.7, 0.7, 0.7)
        else
            GameTooltip:AddLine("Blessing of " .. fam.label .. " - " .. row.name)
            GameTooltip:AddLine(B.ROLE_LABEL[row.role] .. " " .. className(row.class)
                .. ", so they get this instead of the class blessing", 1, 1, 1, true)
            GameTooltip:AddLine("Click: single blessing on them. Cast it after the class one.", 0.7, 0.7, 0.7, true)
        end
        GameTooltip:Show()
    end)
    r:SetScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
    r:Hide()
    return r
end

-- PallyPower colours (2026-11-27): green = on, red = missing / off,
-- nothing = no state to show.
B.TINT = { on = { 0.16, 0.62, 0.2, 0.62 }, off = { 0.78, 0.14, 0.1, 0.66 } }
function B.Tint(r, state)
    if not r.tint then return end
    local c = B.TINT[state]
    r.tint.state = c and state or nil
    if c then r.tint:SetColorTexture(c[1], c[2], c[3], c[4]) else r.tint:SetColorTexture(0, 0, 0, 0) end
end

-- Fills a row's look, and (out of combat only) what clicking it casts.
local function applyRow(r, row, now)
    r.row = row
    r.icon:SetTexture(spellIcon(B.FAMILIES[row.fam].ids[1]))
    local cr, cg, cb = classColor(row.class)
    if row.kind == "class" then
        r.label:SetText(className(row.class))
    else
        r.label:SetText(row.name .. " |cff999999" .. (B.ROLE_LABEL[row.role] or "") .. "|r")
    end
    r.label:SetTextColor(cr, cg, cb)
    r.stripe:SetColorTexture(cr, cg, cb, 1)
    r.stripe:Show()
    local need = row.missing > 0 or (row.left and row.left < 60)
    if row.missing > 0 then
        r.count:SetText((row.total - row.missing) .. "/" .. row.total)
        r.count:SetTextColor(1, 0.45, 0.35)
    else
        r.count:SetText(fmtTime(row.left))
        if row.left and row.left < B.SOON then r.count:SetTextColor(1, 0.82, 0.25)
        else r.count:SetTextColor(0.95, 0.95, 0.95) end
    end
    ns.Panel(r, need and { bright = true } or nil)
    B.Tint(r, row.missing > 0 and "off" or "on")
    local okC, combat = safe(InCombatLockdown)
    if not (okC and combat) then
        local single, greater = B.CastNames(row.fam)
        local left = (row.kind == "class" and greater) or single
        r:SetAttribute("type1", left and "spell" or nil)
        r:SetAttribute("spell1", left)
        r:SetAttribute("unit1", row.unit)
        r:SetAttribute("type2", single and "spell" or nil)
        r:SetAttribute("spell2", single)
        r:SetAttribute("unit2", row.unit)
        r:Show()
    end
end

-- The corner grip, as on the healing frames (2026-11-26: "add a lock thing
-- like the healbot one for our pallypower"): left-drag moves the
-- bar, right-click to lock or unlock it (ForeverUIDB.blessMoveLocked).
local function lockTip(handle)
    if not GameTooltip then return end
    GameTooltip:SetText(ns.db.blessMoveLocked and "Blessings bar locked. Right-click to unlock."
        or "Drag to move the blessings bar. Right-click to lock.")
end

function B.MakeLockHandle(f)
    f:SetMovable(true)
    f:SetClampedToScreen(true)
    local handle = CreateFrame("Button", nil, f)
    handle:SetSize(14, 14)
    handle:SetPoint("BOTTOMRIGHT", f, "TOPRIGHT", 0, 1)
    handle:RegisterForClicks("LeftButtonUp", "RightButtonUp")
    ns.Panel(handle, { alpha = 0.9, edge = 0.7 })
    local c = ns.C.bright
    handle.fuiGrip = {}
    for _, shape in ipairs({ { 8, 1, 0, 0 }, { 1, 8, 0, 0 },
        { 2, 2, -3, 0 }, { 2, 2, 3, 0 }, { 2, 2, 0, 3 }, { 2, 2, 0, -3 } }) do
        local part = handle:CreateTexture(nil, "OVERLAY")
        part:SetSize(shape[1], shape[2])
        part:SetPoint("CENTER", shape[3], shape[4])
        part:SetColorTexture(c[1], c[2], c[3], 1)
        handle.fuiGrip[#handle.fuiGrip + 1] = part
    end
    local hover = handle:CreateTexture(nil, "HIGHLIGHT")
    hover:SetPoint("TOPLEFT", 1, -1)
    hover:SetPoint("BOTTOMRIGHT", -1, 1)
    hover:SetColorTexture(1, 0.85, 0.48, 0.12)
    handle.fuiLock = {}
    for _, shape in ipairs({ { 6, 4, 0, -2 }, { 1, 3, -2, 1 }, { 1, 3, 2, 1 }, { 5, 1, 0, 3 } }) do
        local part = handle:CreateTexture(nil, "OVERLAY", nil, 2)
        part:SetSize(shape[1], shape[2])
        part:SetPoint("CENTER", shape[3], shape[4])
        part:SetColorTexture(c[1], c[2], c[3], 1)
        handle.fuiLock[#handle.fuiLock + 1] = part
    end
    function handle:UpdateLock()
        local locked = ns.db.blessMoveLocked and true or false
        for _, part in ipairs(self.fuiLock) do part:SetShown(locked) end
        for _, part in ipairs(self.fuiGrip) do part:SetShown(not locked) end
    end
    handle:UpdateLock()
    handle:SetScript("OnEnter", function(self)
        if not GameTooltip then return end
        GameTooltip:SetOwner(self, "ANCHOR_TOP")
        lockTip(self)
        GameTooltip:Show()
    end)
    handle:SetScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
    local function finishDrag()
        if not f.fuiDragging then return end
        local x, y = f:GetCenter()
        f:StopMovingOrSizing()
        f.fuiDragging = nil
        local frameScale, uiScale = f:GetEffectiveScale(), UIParent:GetEffectiveScale()
        if type(x) == "number" and type(y) == "number" and type(frameScale) == "number"
            and type(uiScale) == "number" and uiScale > 0 then
            ns.db.pos.blessings = { x = x * frameScale / uiScale, y = y * frameScale / uiScale }
            f:ClearAllPoints()
            f:SetPoint("CENTER", UIParent, "BOTTOMLEFT", x, y)
            if f.SetUserPlaced then f:SetUserPlaced(false) end
        else
            ns.Print("couldn't save the blessings bar position; try again.")
        end
    end
    local function locked() return ns.db.blessMoveLocked or ns.moving or (InCombatLockdown and InCombatLockdown()) end
    handle:SetScript("OnMouseDown", function(self, button)
        if button ~= "LeftButton" or locked() then return end
        -- Drags straight away (2026-11-26: "remove the drag delay").
        self.holding = true
        f:StartMoving()
        f.fuiDragging = true
    end)
    handle:SetScript("OnMouseUp", function(self, button)
        self.holding = false
        if f.fuiDragging then ns.WhenSafe(finishDrag) end
        if button == "RightButton" then
            ns.db.blessMoveLocked = not ns.db.blessMoveLocked
            self:UpdateLock()
            if GameTooltip and GameTooltip:IsShown() then lockTip(self) end
        end
    end)
    handle:SetScript("OnHide", function(self)
        self.holding = false
        if f.fuiDragging then ns.WhenSafe(finishDrag) end
    end)
    f.lockHandle = handle
    return handle
end

-- What Apply blessing casts next, going down your rows: only someone
-- missing one (class blessings before exceptions, as the single one has to
-- go on after). 2026-11-27 ("not reapply buffs to players I already have
-- buffed"): it no longer renews blessings that are still on; a timer
-- under B.SOON turns gold, and once it runs out that one is missing.
B.SOON = 120
function B.NextCast(rows)
    for _, row in ipairs(rows or {}) do
        if row.missing > 0 and row.unit then
            local single, greater = B.CastNames(row.fam)
            local spell = (row.kind == "class" and greater) or single
            if spell then return { spell = spell, unit = row.unit, row = row } end
        end
    end
end

----------------------------------------------------------------------
-- Each person in a class row (2026-12-01: "I don't think it applies buffs
-- to each player properly, like doesnt seperate them"): hovering a class
-- row pops out one bar per person beside it, PallyPower-style - green when
-- they have your blessing, red when missing, their time left - and a click
-- casts the single blessing on just that person.
----------------------------------------------------------------------

local PERSON_W = 104
B.PERSON_W = PERSON_W

local function makePerson(parent, i)
    local b = CreateFrame("Button", "ForeverUIBlessingPerson" .. i, parent, "SecureActionButtonTemplate")
    b:SetSize(PERSON_W, ROW_H)
    b:RegisterForClicks("AnyUp")
    b:SetAttribute("useOnKeyDown", false)
    b:SetAttribute("checkselfcast", false)
    b:SetFrameStrata("HIGH")
    ns.Panel(b)
    b.tint = b:CreateTexture(nil, "BACKGROUND", nil, -6)
    b.tint:SetPoint("TOPLEFT", 1, -1)
    b.tint:SetPoint("BOTTOMRIGHT", -1, 1)
    b.tint:SetColorTexture(0, 0, 0, 0)
    b.name = ns.Text(b, 10)
    b.name:SetPoint("LEFT", 5, 0)
    b.name:SetPoint("RIGHT", -30, 0)
    b.name:SetJustifyH("LEFT")
    b.count = ns.Text(b, 10, ns.C.text, "OVERLAY")
    local face = b.count:GetFont()
    if face then b.count:SetFont(face, 10, "OUTLINE") end
    b.count:SetPoint("RIGHT", b, "RIGHT", -4, 0)
    b.count:SetJustifyH("RIGHT")
    b:SetScript("OnEnter", function(self)
        local p = self.person
        if not p or not GameTooltip then return end
        GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
        GameTooltip:AddLine(p.name)
        local fam = B.FAMILIES[self.fam]
        GameTooltip:AddLine("Blessing of " .. (fam and fam.label or "?") .. ": "
            .. (p.missing and "missing" or (p.left and fmtTime(p.left) .. " left" or "on")), 1, 1, 1)
        GameTooltip:AddLine("Click: single blessing on just them.", 0.7, 0.7, 0.7, true)
        GameTooltip:Show()
    end)
    b:SetScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
    b:Hide()
    return b
end

local function fillPerson(b, p)
    b.person = p
    local cr, cg, cb = classColor(p.class)
    b.name:SetText(p.name)
    b.name:SetTextColor(cr, cg, cb)
    if p.missing then
        b.count:SetText("")
    else
        b.count:SetText(fmtTime(p.left))
        if p.left and p.left < B.SOON then b.count:SetTextColor(1, 0.82, 0.25)
        else b.count:SetTextColor(0.95, 0.95, 0.95) end
    end
    B.Tint(b, p.missing and "off" or "on")
end

-- Pops out the people of class row `r` (out of combat: secure buttons
-- can't be shown or aimed in combat; open ones stay and keep updating).
function B.ShowPeople(r)
    local f = B.bar
    if not f then return end
    local okC, combat = safe(InCombatLockdown)
    if okC and combat then return end
    local row = r and r.row
    if not row or row.kind ~= "class" or not row.people or #row.people == 0 then
        B.HidePeople()
        return
    end
    f.people = f.people or {}
    local single = B.CastNames(row.fam)
    for i, p in ipairs(row.people) do
        local b = f.people[i] or makePerson(f, i)
        f.people[i] = b
        b:ClearAllPoints()
        b:SetPoint("TOPLEFT", r, "TOPRIGHT", 2, -(i - 1) * (ROW_H + 2))
        b.fam = row.fam
        fillPerson(b, p)
        b:SetAttribute("type1", single and "spell" or nil)
        b:SetAttribute("spell1", single)
        b:SetAttribute("unit1", p.unit)
        b:SetAttribute("type2", single and "spell" or nil)
        b:SetAttribute("spell2", single)
        b:SetAttribute("unit2", p.unit)
        b:Show()
    end
    for i = #row.people + 1, #f.people do f.people[i]:Hide() end
    B.peopleFor = r
end

function B.HidePeople()
    local f = B.bar
    if not f or not f.people then B.peopleFor = nil; return end
    local okC, combat = safe(InCombatLockdown)
    if okC and combat then return end
    for _, b in ipairs(f.people) do b:Hide() end
    B.peopleFor = nil
end

-- Keeps an open pop-out up to date: re-aimed out of combat, only its
-- colours and timers in combat.
local function refreshPeople()
    local r = B.peopleFor
    if not r then return end
    local okC, combat = safe(InCombatLockdown)
    if not (okC and combat) then
        B.ShowPeople(r)
        return
    end
    local row = r.row
    if not row or not row.people then return end
    local byName = {}
    for _, p in ipairs(row.people) do byName[p.name] = p end
    for _, b in ipairs(B.bar.people or {}) do
        local p = b.person and byName[b.person.name]
        if p and b:IsShown() then fillPerson(b, p) end
    end
end
B.RefreshPeople = refreshPeople

local function setCast(button, cast)
    button:SetAttribute("type1", cast and "spell" or nil)
    button:SetAttribute("spell1", cast and cast.spell or nil)
    button:SetAttribute("unit1", cast and cast.unit or nil)
end

-- The aura and Apply blessing buttons at the top.
B.AURA_OFF_GRACE = 1.5
local function refreshTop(f, rows)
    local okC, combat = safe(InCombatLockdown)
    local me = unitName("player")
    local key = B.plan and B.plan.auras[me]
    local aura = f.aura
    aura.key = key
    if key then
        aura.icon:SetTexture(spellIcon(B.AURAS[key].ids[1]))
        aura.label:SetText(B.AURAS[key].label .. " Aura")
        local active = B.AuraActive(key)
        -- In combat the client hides your own auras from addons (nil): keep
        -- the last state seen, or what you've cast since (2026-12-01: "aura
        -- isn't green when im in combat it goes to black").
        B.auraOn = B.auraOn or {}
        B.auraOffAt = B.auraOffAt or {}
        local okT, t = safe(GetTime)
        t = okT and type(t) == "number" and t or 0
        if active == nil then
            active = B.auraOn[key]
        elseif active == false and B.auraOn[key] == true then
            -- On a moment ago: only believe "off" once it has lasted a
            -- moment (a blip mustn't turn it red, or make a click cast it
            -- and turn it off for real).
            if not B.auraOffAt[key] then
                B.auraOffAt[key] = t
                if C_Timer and type(C_Timer.After) == "function" then C_Timer.After(B.AURA_OFF_GRACE + 0.1, B.Changed) end
            end
            if t - B.auraOffAt[key] < B.AURA_OFF_GRACE then active = true else B.auraOn[key] = false; B.auraOffAt[key] = nil end
        else
            B.auraOn[key] = active
            B.auraOffAt[key] = nil
        end
        aura.active = active
        aura.count:SetText(active == false and "off" or "")
        ns.Panel(aura, active == false and { bright = true } or nil)
        B.Tint(aura, active == false and "off" or active and "on" or nil)
    else
        aura.active = nil
        B.Tint(aura, nil)
        aura.icon:SetTexture("Interface\\Icons\\Spell_Holy_DevotionAura")
        aura.label:SetText("No aura yet")
        aura.count:SetText("")
        ns.Panel(aura)
    end
    if not (okC and combat) then
        -- Casting the aura you already have turns it off on this client
        -- (2026-12-01: "i can click the aura button and it turns it off"):
        -- while it's on, a click casts nothing.
        local name = key and aura.active ~= true and B.AuraName(key) or nil
        aura:SetAttribute("type1", name and "spell" or nil)
        aura:SetAttribute("spell1", name)
    end
    local apply = f.apply
    local missing = 0
    for _, row in ipairs(rows) do missing = missing + row.missing end
    local nextCast = B.NextCast(rows)
    apply.next = nextCast
    if nextCast then
        local row = nextCast.row
        apply.label:SetText("Apply blessing")
        apply.count:SetText(missing > 0 and tostring(missing) or fmtTime(row.left))
        if missing > 0 then apply.count:SetTextColor(1, 0.45, 0.35) else apply.count:SetTextColor(1, 0.82, 0.25) end
        apply.icon:SetTexture(spellIcon(B.FAMILIES[row.fam].ids[1]))
        ns.Panel(apply, { bright = true })
        B.Tint(apply, missing > 0 and "off" or "on")
    else
        apply.label:SetText(#rows > 0 and "All blessed" or "Nothing to bless")
        apply.count:SetText("")
        apply.icon:SetTexture("Interface\\Icons\\Spell_Holy_GreaterBlessingofKings")
        ns.Panel(apply)
        B.Tint(apply, #rows > 0 and "on" or nil)
    end
    if not (okC and combat) then setCast(apply, nextCast) end
end

function B.Refresh()
    local f = B.bar
    if not f then return end
    local members = B.Members()
    local paladins = B.Paladins(members)
    B.plan = B.Plan(members, paladins)
    local okT, now = safe(GetTime)
    now = okT and now or 0
    local me = unitName("player")
    local rows = B.MyRows(B.plan, me, now)
    B.rows = rows
    refreshTop(f, rows)
    local okC, combat = safe(InCombatLockdown)
    for i = 1, MAX_ROWS do
        local r = f.rows[i]
        if rows[i] then
            applyRow(r, rows[i], now)
        elseif not (okC and combat) then
            r.row = nil
            r:Hide()
        end
    end
    -- The bar itself stays the size of the aura and Apply buttons; the rows
    -- hang below it. Its saved spot is its center, so a fixed size keeps
    -- the top from creeping as rows come and go.
    refreshPeople()
    if B.window and B.window:IsShown() then B.RefreshWindow() end
end

local pending = false
function B.Changed()
    if pending then return end
    pending = true
    if C_Timer and type(C_Timer.After) == "function" then
        C_Timer.After(0.2, function() pending = false; B.Refresh() end)
    else
        pending = false
        B.Refresh()
    end
end

----------------------------------------------------------------------
-- The window: who blesses what (/fui bless)
----------------------------------------------------------------------

local CELL = 30
-- PallyPower-style grid (2026-11-26, "we need a settings thing like this
-- too"): an aura column then every class, a row per paladin with what they
-- know on the left, and Options / Auto-Assign / Clear / Refresh below.
local INFO_W, COL_W, HEAD_H, PAL_H, ICON = 160, 60, 62, 64, 36

local function windowButton(parent, text, w, onClick)
    local b = CreateFrame("Button", nil, parent)
    b:SetSize(w, 22)
    ns.Panel(b)
    b.text = ns.Text(b, 10, ns.C.bright)
    b.text:SetPoint("CENTER")
    b.text:SetText(text)
    b:SetScript("OnClick", onClick)
    b:SetScript("OnEnter", function(self) ns.Panel(self, { bright = true }) end)
    b:SetScript("OnLeave", function(self) ns.Panel(self) end)
    return b
end

local function line(f, layer)
    local t = f:CreateTexture(nil, layer or "BORDER")
    t:SetColorTexture(ns.C.gold[1], ns.C.gold[2], ns.C.gold[3], 0.45)
    return t
end

-- An icon square that can be clicked through a list.
local function iconButton(parent, size)
    local b = CreateFrame("Button", nil, parent)
    b:SetSize(size, size)
    ns.Panel(b)
    b.icon = b:CreateTexture(nil, "ARTWORK")
    b.icon:SetPoint("TOPLEFT", 2, -2)
    b.icon:SetPoint("BOTTOMRIGHT", -2, 2)
    b:RegisterForClicks("LeftButtonUp", "RightButtonUp")
    b:SetScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
    return b
end

function B.BuildWindow()
    local f = CreateFrame("Frame", "ForeverUIBlessings", UIParent)
    f:SetSize(INFO_W + COL_W * (#B.CLASSES + 1) + 24, 300)
    f:SetPoint("CENTER")
    f:SetFrameStrata("DIALOG")
    f:EnableMouse(true)
    ns.Panel(f)
    local title = ns.Text(f, 14, ns.C.bright)
    title:SetPoint("TOP", 0, -10)
    title:SetText("Paladin blessings")
    local close = CreateFrame("Button", nil, f, "UIPanelCloseButton")
    close:SetSize(24, 24)
    close:SetPoint("TOPRIGHT", -4, -4)
    close:SetScript("OnClick", function() f:Hide() end)
    -- Column heads: the aura, then each class with the role most of it plays.
    f.heads = {}
    for i = 0, #B.CLASSES do
        local h = CreateFrame("Frame", nil, f)
        h:SetSize(COL_W, HEAD_H)
        h:SetPoint("TOPLEFT", f, "TOPLEFT", 12 + INFO_W + i * COL_W, -30)
        h.icon = h:CreateTexture(nil, "ARTWORK")
        h.icon:SetSize(30, 30)
        h.icon:SetPoint("TOP", 0, -4)
        h.text = ns.Text(h, 9)
        h.text:SetPoint("TOP", h.icon, "BOTTOM", 0, -3)
        h.role = ns.Text(h, 9, ns.C.muted)
        h.role:SetPoint("TOP", h.text, "BOTTOM", 0, -1)
        local class = B.CLASSES[i]
        h.class = class
        if not class then
            h.icon:SetTexture(spellIcon(B.AURAS.devotion.ids[1]))
            h.text:SetText("Aura")
        else
            local coords = type(CLASS_ICON_TCOORDS) == "table" and CLASS_ICON_TCOORDS[class]
            if coords then
                h.icon:SetTexture("Interface\\GLUES\\CHARACTERCREATE\\UI-CHARACTERCREATE-CLASSES")
                h.icon:SetTexCoord(coords[1], coords[2], coords[3], coords[4])
            else
                h.icon:SetTexture("Interface\\Icons\\ClassIcon_" .. class:sub(1, 1) .. class:sub(2):lower())
            end
            h.text:SetText(className(class))
            h.text:SetTextColor(classColor(class))
        end
        f.heads[i + 1] = h
        if i > 0 then
            local v = line(f)
            v:SetWidth(1)
            h.divider = v
        end
    end
    f.heads[1].divider = line(f)
    f.heads[1].divider:SetWidth(1)
    f.rule = line(f)
    f.rule:SetHeight(1)
    f.rule:SetPoint("TOPLEFT", f, "TOPLEFT", 10, -30 - HEAD_H)
    f.rule:SetPoint("TOPRIGHT", f, "TOPRIGHT", -10, -30 - HEAD_H)
    -- Bottom buttons, right to left like PallyPower's.
    f.refresh = windowButton(f, "Refresh", 100, function()
        B.Announce(); B.Send("H"); B.Changed()
    end)
    f.refresh:SetPoint("BOTTOMRIGHT", -12, 12)
    f.clear = windowButton(f, "Clear", 100, function() B.ClearAll() end)
    f.clear:SetPoint("RIGHT", f.refresh, "LEFT", -8, 0)
    f.auto = windowButton(f, "Auto-Assign", 110, function() B.AutoAssign() end)
    f.auto:SetPoint("RIGHT", f.clear, "LEFT", -8, 0)
    f.options = windowButton(f, "Options", 100, function()
        if ns.OpenOptions then ns.OpenOptions() end
    end)
    f.options:SetPoint("RIGHT", f.auto, "LEFT", -8, 0)
    f.status = ns.Text(f, 10, ns.C.muted)
    f.status:SetPoint("BOTTOMLEFT", 14, 18)
    f.status:SetPoint("RIGHT", f.options, "LEFT", -10, 0)
    f.status:SetJustifyH("LEFT")
    f.cells, f.names, f.people, f.auraCells, f.known = {}, {}, {}, {}, {}
    if ns.MakeWindowMovable then ns.MakeWindowMovable(f, "ForeverUIBlessings") end
    f:Hide()
    B.window = f
    return f
end

local function pool(list, i, make)
    list[i] = list[i] or make()
    return list[i]
end

function B.RefreshWindow()
    local f = B.window
    if not f then return end
    local members = B.Members()
    local paladins = B.Paladins(members)
    local plan = B.plan or B.Plan(members, paladins)
    for _, t in ipairs({ f.cells, f.names, f.people, f.auraCells, f.known }) do
        for _, x in ipairs(t) do x:Hide() end
    end
    -- Heads: dim the classes nobody in the group plays.
    for i, h in ipairs(f.heads) do
        if h.class then
            local c = plan.classes[h.class]
            h.role:SetText(c and (B.ROLE_LABEL[c.role] or "") or "")
            h:SetAlpha(c and #c.members > 0 and 1 or 0.4)
        end
    end
    local gridTop = -30 - HEAD_H
    local knownN, cellN = 0, 0
    for pi, p in ipairs(paladins) do
        local top = gridTop - (pi - 1) * PAL_H
        -- Left: who, their role, the blessings they know and their symbols.
        local label = pool(f.names, pi, function()
            local fs = ns.Text(f, 11, ns.C.bright)
            fs:SetWidth(INFO_W - 8)
            fs:SetJustifyH("LEFT")
            fs.sub = ns.Text(f, 9, ns.C.muted)
            fs.sub:SetWidth(INFO_W - 8)
            fs.sub:SetJustifyH("LEFT")
            fs.sub:SetPoint("TOPLEFT", fs, "BOTTOMLEFT", 0, -2)
            return fs
        end)
        label:ClearAllPoints()
        label:SetPoint("TOPLEFT", f, "TOPLEFT", 14, top - 6)
        label:SetText(p.name)
        local sym = p.symbols and ("  |TInterface\\Icons\\INV_Misc_Book_08:12|t " .. p.symbols) or ""
        label.sub:SetText((B.ROLE_LABEL[p.role] or "") .. (p.addon and "" or "  (no Forever UI)") .. sym)
        label:Show(); label.sub:Show()
        local k = 0
        for _, fam in ipairs(B.ORDER) do
            if p.families[fam] then
                k = k + 1
                knownN = knownN + 1
                local t = pool(f.known, knownN, function()
                    local tex = f:CreateTexture(nil, "ARTWORK")
                    tex:SetSize(16, 16)
                    return tex
                end)
                local famData = B.FAMILIES[fam]
                t:SetTexture(spellIcon((p.greater and famData.greater and famData.greater[1]) or famData.ids[1]))
                t:ClearAllPoints()
                t:SetPoint("TOPLEFT", f, "TOPLEFT", 14 + (k - 1) * 19, top - 38)
                t:Show()
            end
        end
        -- The aura column.
        local ac = pool(f.auraCells, pi, function()
            local b = iconButton(f, ICON)
            b:SetScript("OnClick", function(self, button)
                B.SetAura(self.pal.name, B.CycleAura(self.pal, self.key, button == "RightButton"))
            end)
            b:SetScript("OnEnter", function(self)
                if not GameTooltip then return end
                GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
                GameTooltip:AddLine(self.pal.name .. ": " .. (self.key and (B.AURAS[self.key].label .. " Aura") or "no aura"))
                GameTooltip:AddLine("Click for the next aura they know, right-click to go back.", 0.7, 0.7, 0.7, true)
                GameTooltip:Show()
            end)
            return b
        end)
        ac.pal, ac.key = p, plan.auras and plan.auras[p.name]
        ac:ClearAllPoints()
        ac:SetPoint("CENTER", f, "TOPLEFT", 12 + INFO_W + COL_W / 2, top - PAL_H / 2)
        if ac.key then ac.icon:SetTexture(spellIcon(B.AURAS[ac.key].ids[1])); ac.icon:Show() else ac.icon:Hide() end
        ac:Show()
        -- One square per class.
        for ci, class in ipairs(B.CLASSES) do
            cellN = cellN + 1
            local cell = pool(f.cells, cellN, function()
                local b = iconButton(f, ICON)
                b:SetScript("OnClick", function(self, button)
                    B.SetClass(self.pal.name, self.class, B.Cycle(self.pal, self.fam, button == "RightButton"))
                end)
                b:SetScript("OnEnter", function(self)
                    if not GameTooltip then return end
                    GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
                    local fam = self.fam and B.FAMILIES[self.fam]
                    GameTooltip:AddLine(self.pal.name .. ": " .. className(self.class) .. "s")
                    GameTooltip:AddLine(fam and ("Blessing of " .. fam.label) or "Nothing", 1, 1, 1)
                    GameTooltip:AddLine("Click for the next blessing, right-click to go back.", 0.7, 0.7, 0.7, true)
                    GameTooltip:Show()
                end)
                return b
            end)
            local c = plan.classes[class]
            local manual = B.state.manual[p.name] and B.state.manual[p.name][class]
            cell.pal, cell.class = p, class
            cell.fam = (c and c.give[p.name]) or (manual or nil)
            cell:ClearAllPoints()
            cell:SetPoint("CENTER", f, "TOPLEFT", 12 + INFO_W + ci * COL_W + COL_W / 2, top - PAL_H / 2)
            if cell.fam then
                cell.icon:SetTexture(spellIcon(B.FAMILIES[cell.fam].ids[1]))
                cell.icon:Show()
            else
                cell.icon:Hide()
            end
            cell:SetAlpha(c and #c.members > 0 and 1 or 0.6)
            cell:Show()
        end
    end
    local y = gridTop - math.max(1, #paladins) * PAL_H - 10
    if #paladins == 0 then
        f.empty = f.empty or ns.Text(f, 11, ns.C.muted)
        f.empty:SetPoint("TOPLEFT", f, "TOPLEFT", 14, gridTop - 20)
        f.empty:SetText("No paladins in the group.")
        f.empty:Show()
    elseif f.empty then
        f.empty:Hide()
    end
    -- The people: role (click to correct) and any single blessings they get.
    y = y - math.max(1, #paladins) * (CELL + 4) - 14
    local okT, now = safe(GetTime)
    local shown = 0
    table.sort(members, function(a, b)
        if a.class ~= b.class then return a.class < b.class end
        return a.name < b.name
    end)
    local PER_COL = math.ceil(#members / 3)
    for _, m in ipairs(members) do
        shown = shown + 1
        local row = pool(f.people, shown, function()
            local b = CreateFrame("Button", nil, f)
            b:SetSize(math.floor((INFO_W + COL_W * (#B.CLASSES + 1)) / 3) - 6, 16)
            b.text = ns.Text(b, 10)
            b.text:SetPoint("LEFT")
            b.text:SetPoint("RIGHT")
            b.text:SetJustifyH("LEFT")
            b:RegisterForClicks("LeftButtonUp", "RightButtonUp")
            b:SetScript("OnClick", function(self, button)
                local order = { false, "tank", "melee", "ranged", "caster", "healer" }
                local now = B.DB().roleSet[self.m.name] or false
                local at = 1
                for i, v in ipairs(order) do if v == now then at = i end end
                at = at + (button == "RightButton" and -1 or 1)
                if at < 1 then at = #order elseif at > #order then at = 1 end
                B.SetRole(self.m.name, order[at] or nil)
            end)
            b:SetScript("OnEnter", function(self)
                if not GameTooltip then return end
                GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
                GameTooltip:AddLine(self.m.name)
                local how = ({ set = "picked by you", addon = "from their talents (Forever UI)",
                    group = "from their group role", class = "guessed from their class" })[self.m.roleSource] or ""
                GameTooltip:AddLine(B.ROLE_LABEL[self.m.role] .. " - " .. how, 1, 1, 1)
                GameTooltip:AddLine("Click to set their role by hand; back to automatic after Healer.", 0.7, 0.7, 0.7, true)
                GameTooltip:Show()
            end)
            b:SetScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
            return b
        end)
        row.m = m
        row:ClearAllPoints()
        local col, at = math.floor((shown - 1) / PER_COL), (shown - 1) % PER_COL
        row:SetPoint("TOPLEFT", f, "TOPLEFT", 14 + col * math.floor((INFO_W + COL_W * (#B.CLASSES + 1)) / 3), y - at * 18)
        local r, g, b = classColor(m.class)
        local extras = {}
        for _, p in ipairs(paladins) do
            local fam = plan.overrides[p.name] and plan.overrides[p.name][m.name]
            if fam then extras[#extras + 1] = B.FAMILIES[fam].label .. " from " .. p.name end
        end
        local color = string.format("|cff%02x%02x%02x", math.floor(r * 255), math.floor(g * 255), math.floor(b * 255))
        row.text:SetText(color .. m.name .. "|r  " .. (B.ROLE_LABEL[m.role] or "")
            .. (m.roleSource == "set" and " |cffe3c06a(set)|r" or "")
            .. (#extras > 0 and ("  |cff999999- " .. table.concat(extras, ", ") .. " instead|r") or ""))
        row:Show()
    end
    -- The dividers stop above the people list; the window fits it all.
    local gridBottom = gridTop - math.max(1, #paladins) * PAL_H
    for _, h in ipairs(f.heads) do
        if h.divider then
            h.divider:ClearAllPoints()
            h.divider:SetPoint("TOPLEFT", h, "TOPLEFT", 0, -2)
            h.divider:SetHeight(HEAD_H - 2 + (gridTop - gridBottom))
        end
    end
    f:SetHeight(-(y - PER_COL * 18) + 50)
    local manual = next(B.state.manual) ~= nil or next(B.state.manualOver) ~= nil
    f.status:SetText(#paladins == 0 and "No paladins in the group."
        or manual and "Changed by hand - Auto-assign plans it again."
        or "Planned automatically from everyone's roles.")
end

function B.Toggle()
    local f = B.window or B.BuildWindow()
    if f:IsShown() then f:Hide() else f:Show(); B.Refresh(); B.RefreshWindow() end
end

----------------------------------------------------------------------
-- The module
----------------------------------------------------------------------

ns.Module("blessings", "Paladin blessings", function(m)
    if C_ChatInfo and type(C_ChatInfo.RegisterAddonMessagePrefix) == "function" then
        pcall(C_ChatInfo.RegisterAddonMessagePrefix, B.PREFIX)
    end
    ns.On("CHAT_MSG_ADDON", function(_, prefix, msg, _, sender)
        if prefix == B.PREFIX then B.Receive(msg, sender) end
    end)
    -- Everyone with Forever UI says their role, so paladins can plan for it.
    local lastRoster = ""
    ns.On("GROUP_ROSTER_UPDATE", function()
        local names = {}
        for _, mem in ipairs(B.Members()) do names[#names + 1] = mem.name end
        local roster = table.concat(names, ",")
        if roster ~= lastRoster then
            if #names > 1 and #roster > #lastRoster then
                B.Send("H")
                B.Announce()
            end
            lastRoster = roster
        end
        B.Changed()
    end)
    for _, event in ipairs({ "PLAYER_TALENT_UPDATE", "CHARACTER_POINTS_CHANGED", "SPELLS_CHANGED", "LEARNED_SPELL_IN_TAB" }) do
        ns.OnOptional(event, function() B.Announce(); B.Changed() end)
    end
    ns.On("PLAYER_ENTERING_WORLD", function() B.Send("H"); B.Announce(); B.Changed() end)
    if unitClass("player") ~= "PALADIN" then return end
    local f = CreateFrame("Frame", "ForeverUIBlessingBar", UIParent)
    f:SetSize(ROW_W, 2 * ROW_H + 2)
    ns.Place(f, "blessings", "Paladin blessings", { "LEFT", "LEFT", 20, 120 })
    B.MakeLockHandle(f)
    f.rows = {}
    for i = 1, MAX_ROWS do f.rows[i] = makeRow(f, i) end
    -- The aura on top: click casts it, right-click picks the next one you know.
    local aura = makeRow(f, -1)
    aura:SetAttribute("type2", nil)
    aura:SetScript("PostClick", function(self, button)
        local okC, combat = safe(InCombatLockdown)
        if button ~= "RightButton" then
            -- Cast: no second click may turn it straight back off.
            if not (okC and combat) and self:GetAttribute("type1") then
                self:SetAttribute("type1", nil)
                self:SetAttribute("spell1", nil)
            end
            return
        end
        if okC and combat then return end
        local me = unitName("player")
        local mine = B.Mine()
        local nextAura = B.CycleAura({ auras = mine.auras }, self.key, IsShiftKeyDown and IsShiftKeyDown())
        if me and nextAura then B.SetAura(me, nextAura) end
    end)
    aura:SetScript("OnEnter", function(self)
        if not GameTooltip then return end
        GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
        GameTooltip:AddLine(self.key and (B.AURAS[self.key].label .. " Aura") or "Aura")
        GameTooltip:AddLine("Click: cast it (does nothing while it's on). Right-click: pick another (Shift goes back).",
            0.7, 0.7, 0.7, true)
        GameTooltip:AddLine("Each paladin gets a different aura; a change goes to the group.", 0.7, 0.7, 0.7, true)
        GameTooltip:Show()
    end)
    aura:Show()
    f.aura = aura
    -- A little gear in the top-right corner opens the assignment window
    -- (2026-11-26: "add a little settings button to top right corner").
    -- Its own (non-secure) button, so clicking it never casts the aura.
    local gear = CreateFrame("Button", nil, f)
    -- Above the bar, next to the lock grip (the squares have no room).
    gear:SetSize(14, 14)
    gear:SetPoint("RIGHT", f.lockHandle, "LEFT", -2, 0)
    ns.Panel(gear, { alpha = 0.9, edge = 0.7 })
    gear.icon = gear:CreateTexture(nil, "ARTWORK")
    gear.icon:SetPoint("TOPLEFT", 2, -2)
    gear.icon:SetPoint("BOTTOMRIGHT", -2, 2)
    gear.icon:SetTexture("Interface\\AddOns\\ForeverUI\\Art\\meter-settings")
    gear.icon:SetVertexColor(ns.C.muted[1], ns.C.muted[2], ns.C.muted[3])
    gear:SetScript("OnClick", function() B.Toggle() end)
    gear:SetScript("OnEnter", function(self)
        self.icon:SetVertexColor(ns.C.bright[1], ns.C.bright[2], ns.C.bright[3])
        if not GameTooltip then return end
        GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
        GameTooltip:AddLine("Blessing assignments")
        GameTooltip:AddLine("Who blesses what, auras, roles. Also /fui bless.", 0.7, 0.7, 0.7, true)
        GameTooltip:Show()
    end)
    gear:SetScript("OnLeave", function(self)
        self.icon:SetVertexColor(ns.C.muted[1], ns.C.muted[2], ns.C.muted[3])
        if GameTooltip then GameTooltip:Hide() end
    end)
    f.gear = gear
    -- Red already says the aura is off; no "off" text on the icon.
    aura.count:SetAlpha(0)
    -- Apply blessing: each click casts the next one needed, down the list.
    local apply = makeRow(f, 0)
    apply:SetScript("PreClick", function(self)
        local okC, combat = safe(InCombatLockdown)
        if okC and combat then return end
        B.Refresh()
    end)
    apply:SetScript("OnEnter", function(self)
        if not GameTooltip then return end
        GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
        GameTooltip:AddLine("Apply blessing")
        local n = self.next
        if n then
            local row = n.row
            GameTooltip:AddLine("Next: " .. n.spell .. " on " .. (row.name or (className(row.class) .. "s")), 1, 1, 1, true)
        else
            GameTooltip:AddLine("Everyone has your blessings.", 1, 1, 1)
        end
        GameTooltip:AddLine("Keep clicking: it goes down the list below, only to people missing a blessing.", 0.7, 0.7, 0.7, true)
        GameTooltip:Show()
    end)
    apply:Show()
    f.apply = apply
    B.bar = f
    ns.On("UNIT_AURA", function() B.Changed() end)
    ns.On("PLAYER_REGEN_ENABLED", function() B.Refresh() end)
    -- Just before combat locks the buttons: close the pop-out.
    ns.On("PLAYER_REGEN_DISABLED", function() B.HidePeople() end)
    -- Auras you cast in combat, while the client hides them from us.
    ns.On("UNIT_SPELLCAST_SUCCEEDED", function(_, unit, _, spellID)
        if ns.Secret(unit) or unit ~= "player" or ns.Secret(spellID) then return end
        local key = B.AURA_BY_ID[spellID]
        if not key then return end
        B.auraOn = B.auraOn or {}
        local was = B.auraOn[key]
        for k in pairs(B.AURAS) do B.auraOn[k] = false end
        B.auraOn[key] = not was -- casting the one you have turns it off
        B.Changed()
    end)
    -- Class rows pop out their people on hover; the pop-out closes once
    -- the mouse is off both (out of combat).
    for _, r in ipairs(f.rows) do
        r:HookScript("OnEnter", function(self) B.ShowPeople(self) end)
    end
    local watch = CreateFrame("Frame", nil, f)
    local since = 0
    watch:SetScript("OnUpdate", function(_, dt)
        since = since + (dt or 0)
        if since < 0.15 or not B.peopleFor then return end
        since = 0
        if B.peopleFor:IsMouseOver() then return end
        for _, b in ipairs(f.people or {}) do
            if b:IsShown() and b:IsMouseOver() then return end
        end
        B.HidePeople()
    end)
    -- Timers count down between aura changes.
    local elapsed = 0
    f:SetScript("OnUpdate", function(_, dt)
        elapsed = elapsed + dt
        if elapsed >= 1 then elapsed = 0; B.Refresh() end
    end)
    B.Refresh()
end)
