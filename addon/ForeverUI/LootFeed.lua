-- Loot feed (2026-12-01: "i have faster loot on but I still want to see like
-- a popup of the items I picked up like even just scrolling text", then
-- "yeah build it into forever ui").
--
-- A short list of what you just got: item icon, name in its quality colour
-- and how many, newest at the bottom, each line fading out after a few
-- seconds. The same item again within a moment adds to its line instead.
-- Money you loot shows too.
--
-- Where it comes from: the game's own "You receive loot: ..." messages
-- (any loot, created and pushed items too - fast loot included). If the
-- client hides a message from addons (as it can in instances and combat),
-- the bags are compared before and after instead.
local _, ns = ...
local L = {}
ns.LootFeed = L

L.MAX = 6         -- lines on screen
L.HOLD = 5        -- seconds fully shown
L.FADE = 1        -- seconds fading out
L.MERGE = 3       -- the same item within this many seconds joins its line
local LINE_H, WIDTH, ICON = 22, 280, 18

local function safe(fn, ...)
    if type(fn) ~= "function" then return nil end
    local ok, a, b, c, d, e, f, g, h, i, j, k = pcall(fn, ...)
    if ok then return a, b, c, d, e, f, g, h, i, j, k end
end

local function now()
    local t = safe(GetTime)
    return (type(t) == "number" and not ns.Secret(t)) and t or 0
end

----------------------------------------------------------------------
-- Reading the loot messages
----------------------------------------------------------------------

-- "You receive loot: %sx%d." -> a Lua pattern catching the link and count.
local function toPattern(format)
    if type(format) ~= "string" or format == "" then return nil end
    local p = format:gsub("([%(%)%.%+%-%*%?%[%]%^%$])", "%%%1")
    p = p:gsub("%%s", "(.+)"):gsub("%%d", "(%%d+)")
    return "^" .. p .. "$"
end

-- Your own loot only; others' rolls and loot ("Bob receives loot") are not.
local SELF_FORMATS = {
    { "LOOT_ITEM_SELF_MULTIPLE", true }, { "LOOT_ITEM_SELF", false },
    { "LOOT_ITEM_PUSHED_SELF_MULTIPLE", true }, { "LOOT_ITEM_PUSHED_SELF", false },
    { "LOOT_ITEM_CREATED_SELF_MULTIPLE", true }, { "LOOT_ITEM_CREATED_SELF", false },
    { "LOOT_ITEM_BONUS_ROLL_SELF_MULTIPLE", true }, { "LOOT_ITEM_BONUS_ROLL_SELF", false },
}
local FALLBACK = {
    LOOT_ITEM_SELF = "You receive loot: %s.", LOOT_ITEM_SELF_MULTIPLE = "You receive loot: %sx%d.",
    LOOT_ITEM_PUSHED_SELF = "You receive item: %s.", LOOT_ITEM_PUSHED_SELF_MULTIPLE = "You receive item: %sx%d.",
    LOOT_ITEM_CREATED_SELF = "You create: %s.", LOOT_ITEM_CREATED_SELF_MULTIPLE = "You create: %sx%d.",
}
local patterns
local function selfPatterns()
    if patterns then return patterns end
    patterns = {}
    for _, f in ipairs(SELF_FORMATS) do
        local format = _G[f[1]]
        if type(format) ~= "string" then format = FALLBACK[f[1]] end
        local p = toPattern(format)
        if p then patterns[#patterns + 1] = { p, f[2] } end
    end
    return patterns
end

-- The item link and count in one of your loot messages, or nil.
function L.Parse(msg)
    if type(msg) ~= "string" or ns.Secret(msg) then return nil end
    for _, p in ipairs(selfPatterns()) do
        local link, count = msg:match(p[1])
        if link and link:find("|Hitem:", 1, true) then
            return link, p[2] and tonumber(count) or 1
        end
    end
end

----------------------------------------------------------------------
-- The lines
----------------------------------------------------------------------

L.entries = {} -- oldest first: { key, link, name, icon, quality, count, money, at }

local function itemID(link)
    return tonumber(type(link) == "string" and link:match("|Hitem:(%d+)") or nil)
end

local function describe(link, id)
    local name, _, quality, _, _, _, _, _, _, icon = safe(C_Item and C_Item.GetItemInfo or GetItemInfo, link or id)
    if ns.Secret(name) then name = nil end
    name = (type(name) == "string" and name) or (type(link) == "string" and link:match("|h%[(.-)%]|h")) or "Item"
    if not icon and id then
        local _, _, _, _, instantIcon = safe(C_Item and C_Item.GetItemInfoInstant or GetItemInfoInstant, id)
        icon = instantIcon
    end
    if not quality and type(link) == "string" then
        local hex = link:match("|c(%x%x%x%x%x%x%x%x)")
        if hex then
            for q, c in pairs(ITEM_QUALITY_COLORS or {}) do
                if type(c) == "table" and c.hex and c.hex:lower():find(hex:lower(), 1, true) then quality = q; break end
            end
        end
    end
    return name, icon, quality
end

function L.AddItem(link, count, id)
    id = id or itemID(link)
    if not id and not link then return end
    count = tonumber(count) or 1
    local t = now()
    local key = "item:" .. tostring(id or link)
    for _, e in ipairs(L.entries) do
        if e.key == key and t - e.at <= L.MERGE then
            e.count, e.at = e.count + count, t
            L.Layout()
            return e
        end
    end
    local name, icon, quality = describe(link, id)
    local e = { key = key, link = link, id = id, name = name, icon = icon, quality = quality, count = count, at = t }
    L.Push(e)
    return e
end

function L.AddMoney(copper)
    copper = tonumber(copper)
    if not copper or copper <= 0 then return end
    local t = now()
    for _, e in ipairs(L.entries) do
        if e.money and t - e.at <= L.MERGE then
            e.money, e.at = e.money + copper, t
            L.Layout()
            return e
        end
    end
    local e = { key = "money", money = copper, at = t, icon = "Interface\\Icons\\INV_Misc_Coin_01" }
    L.Push(e)
    return e
end

function L.Push(e)
    table.insert(L.entries, e)
    while #L.entries > L.MAX do table.remove(L.entries, 1) end
    L.Layout()
end

local function moneyText(copper)
    if type(GetCoinTextureString) == "function" then
        local ok, text = pcall(GetCoinTextureString, copper)
        if ok and type(text) == "string" then return text end
    end
    local g, s, c = math.floor(copper / 10000), math.floor(copper / 100) % 100, copper % 100
    local parts = {}
    if g > 0 then parts[#parts + 1] = "|cffffd700" .. g .. "g|r" end
    if s > 0 then parts[#parts + 1] = "|cffc7c7cf" .. s .. "s|r" end
    if c > 0 or #parts == 0 then parts[#parts + 1] = "|cffeda55f" .. c .. "c|r" end
    return table.concat(parts, " ")
end
L.MoneyText = moneyText

function L.LineText(e)
    if e.money then return moneyText(e.money) end
    local c = e.quality and ITEM_QUALITY_COLORS and ITEM_QUALITY_COLORS[e.quality]
    local hex = c and c.hex or "|cffffffff"
    return hex .. e.name .. "|r" .. (e.count > 1 and ("|cffbbbbbb x" .. e.count .. "|r") or "")
end

----------------------------------------------------------------------
-- Drawing
----------------------------------------------------------------------

local function makeLine(parent)
    local line = CreateFrame("Frame", nil, parent)
    line:SetSize(WIDTH, LINE_H)
    line.bg = line:CreateTexture(nil, "BACKGROUND")
    line.bg:SetAllPoints()
    line.bg:SetColorTexture(0, 0, 0, 0.45)
    line.icon = line:CreateTexture(nil, "ARTWORK")
    line.icon:SetSize(ICON, ICON)
    line.icon:SetPoint("LEFT", 3, 0)
    line.icon:SetTexCoord(0.07, 0.93, 0.07, 0.93)
    line.text = ns.Text(line, 12)
    line.text:SetPoint("LEFT", line.icon, "RIGHT", 6, 0)
    line.text:SetPoint("RIGHT", -4, 0)
    line.text:SetJustifyH("LEFT")
    line:EnableMouse(true)
    line:SetScript("OnEnter", function(self)
        local e = self.entry
        if not e or not GameTooltip then return end
        GameTooltip:SetOwner(self, "ANCHOR_LEFT")
        if e.link and GameTooltip.SetHyperlink and pcall(GameTooltip.SetHyperlink, GameTooltip, e.link) then
            -- shown
        elseif e.id and GameTooltip.SetItemByID then
            pcall(GameTooltip.SetItemByID, GameTooltip, e.id)
        else
            GameTooltip:SetText(L.LineText(e))
        end
        GameTooltip:Show()
        e.at = now() -- hovering keeps it up
    end)
    line:SetScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
    line:Hide()
    return line
end

-- Newest at the bottom; older lines move up.
function L.Layout()
    local f = L.frame
    if not f then return end
    local n = #L.entries
    for i = 1, L.MAX do
        local line = f.lines[i]
        local e = L.entries[n - i + 1]
        if e then
            line.entry = e
            line.icon:SetTexture(e.icon or "Interface\\Icons\\INV_Misc_QuestionMark")
            line.text:SetText(L.LineText(e))
            line:ClearAllPoints()
            line:SetPoint("BOTTOMLEFT", f, "BOTTOMLEFT", 0, (i - 1) * (LINE_H + 2))
            line:Show()
        else
            line.entry = nil
            line:Hide()
        end
    end
    L.Fade()
end

-- Each line fades out after L.HOLD; gone ones are dropped.
function L.Fade()
    local f = L.frame
    if not f then return end
    local t = now()
    local changed = false
    for i = #L.entries, 1, -1 do
        if t - L.entries[i].at >= L.HOLD + L.FADE then
            table.remove(L.entries, i)
            changed = true
        end
    end
    if changed then L.Layout(); return end
    for _, line in ipairs(f.lines) do
        local e = line.entry
        if e then
            local age = t - e.at
            line:SetAlpha(age <= L.HOLD and 1 or math.max(0, 1 - (age - L.HOLD) / L.FADE))
        end
    end
end

----------------------------------------------------------------------
-- When a message is hidden: compare the bags
----------------------------------------------------------------------

local function bagCounts()
    local out = {}
    local C = C_Container
    local slots = C and C.GetContainerNumSlots or GetContainerNumSlots
    for bag = 0, (NUM_BAG_SLOTS or 4) do
        local n = tonumber((safe(slots, bag))) or 0
        for slot = 1, n do
            local info = C and C.GetContainerItemInfo and safe(C.GetContainerItemInfo, bag, slot)
            if type(info) == "table" and not ns.Secret(info) and not ns.Secret(info.itemID) and info.itemID then
                local id = info.itemID
                local rec = out[id] or { count = 0, link = info.hyperlink }
                rec.count = rec.count + (tonumber(info.stackCount) or 1)
                out[id] = rec
            end
        end
    end
    return out
end
L.BagCounts = bagCounts

function L.Snapshot()
    L.bags = bagCounts()
end

-- What's new in the bags since the last look, as loot lines.
function L.DiffBags()
    local before = L.bags
    local after = bagCounts()
    L.bags = after
    if not before then return end
    for id, rec in pairs(after) do
        local had = before[id] and before[id].count or 0
        if rec.count > had then L.AddItem(rec.link, rec.count - had, id) end
    end
end

----------------------------------------------------------------------
-- The module
----------------------------------------------------------------------

ns.Module("lootfeed", "Loot feed", function(m)
    local f = CreateFrame("Frame", "ForeverUILootFeed", UIParent)
    f:SetSize(WIDTH, L.MAX * (LINE_H + 2))
    ns.Place(f, "lootfeed", "Loot feed", { "BOTTOMRIGHT", "BOTTOMRIGHT", -260, 260 })
    f.lines = {}
    for i = 1, L.MAX do f.lines[i] = makeLine(f) end
    L.frame = f
    local since = 0
    f:SetScript("OnUpdate", function(_, dt)
        since = since + (dt or 0)
        if since >= 0.05 and #L.entries > 0 then since = 0; L.Fade() end
    end)

    -- Loot messages; a hidden one means "read the bags next time they change".
    ns.On("CHAT_MSG_LOOT", function(_, msg)
        if ns.Secret(msg) then L.diffPending = now(); return end
        local link, count = L.Parse(msg)
        if link then
            L.AddItem(link, count)
        end
    end)
    ns.On("BAG_UPDATE_DELAYED", function()
        if L.diffPending and now() - L.diffPending < 5 then
            L.diffPending = nil
            L.DiffBags()
        else
            L.Snapshot()
        end
    end)

    -- Money you loot: the gold going up while a loot window is open or
    -- just closed (selling or the mail don't count).
    local money = safe(GetMoney)
    local lootingUntil = 0
    local function looting() lootingUntil = now() + 2 end
    for _, event in ipairs({ "LOOT_OPENED", "LOOT_READY", "LOOT_CLOSED", "LOOT_SLOT_CLEARED" }) do
        ns.OnOptional(event, looting)
    end
    ns.On("PLAYER_MONEY", function()
        local new = safe(GetMoney)
        if type(new) ~= "number" or ns.Secret(new) then return end
        if type(money) == "number" and new > money and now() <= lootingUntil then L.AddMoney(new - money) end
        money = new
    end)
    ns.On("PLAYER_ENTERING_WORLD", function() L.Snapshot(); money = safe(GetMoney) end)
end)

-- /fui loot: a sample, to see and place it.
function L.Demo()
    if not L.frame then ns.Print("switch on Loot feed in Options and /reload first."); return end
    L.AddItem("|cff1eff00|Hitem:2070::::::::|h[Birchwood Maul]|h|r", 1)
    L.AddItem("|cffffffff|Hitem:2589::::::::|h[Linen Cloth]|h|r", 4)
    L.AddMoney(1234)
end
