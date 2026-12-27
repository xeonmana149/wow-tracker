-- Forever Gold - the Farming Session window (was "Kills & Loot")
--
-- The kill and loot tracker in a small window of its own, apart from the
-- main Forever Gold window. It starts as a thin strip and grows downward as
-- kills and loot come in (scrolling once it reaches MAX_LIST). Drag it by
-- its top bar; "-" folds it to the bar alone. It remembers where you put it
-- and whether it was open.
--
--   Kills  - every mob killed this trip with what a kill is worth, and under
--            each one a row of what it drops and how often ("Linen 35%").
--            Click a mob for the details. Gathering is listed node by node.
--   Loot   - everything looted, most valuable first
--   Money  - real money in and out: auction sales, vendor sales, coin, repairs
--
-- All the counting happens in Tracker.lua; this file only shows it.

local _, ns = ...
local floor, max, min = math.floor, math.max, math.min

local W = 286
local MAX_LIST = 440
local ART = "Interface\\AddOns\\ForeverGold\\Art\\"
local SKULL = "Interface\\AddOns\\ForeverGold\\Art\\gold-skull.tga"
local PICK = "Interface\\AddOns\\ForeverGold\\Art\\gold-gather.tga"

local win
local view = { tab = "kills", sort = "recent", open = {} }

local function kit()
    return ns.UIKit
end

local function plural(n, word)
    return n .. " " .. word .. (n == 1 and "" or "s")
end

local function pct(r)
    if r <= 0 then
        return "0%"
    elseif r < 0.01 then
        return "<1%"
    end
    return floor(r * 100 + 0.5) .. "%"
end

-- "Vendor 12c  ·  Auction 1s 20c" for n of an item (auction after the 5% cut;
-- "no auction" when it can't be sold there or has no price yet).
local function priceLine(id, n)
    n = max(1, n or 1)
    local G = kit().GREY
    local ve = ns.VendorSell(id)
    local c = ns.Char()
    local tradeable = not (c.bound and c.bound[id]) and not ns.Untradeable(id)
    local ah = tradeable and ns.AHNet and ns.AHNet(id) or nil
    local each = n > 1 and " each" or ""
    local v = "Vendor " .. (ve and ve > 0 and ns.StripCodes(ns.Money(ve)) or "none")
    local a = "Auction " .. (ah and ns.StripCodes(ns.Money(ah)) or (tradeable and "no price yet" or "can't be sold"))
    return G .. v .. "  ·  " .. a .. each .. "|r", ve, ah
end

local SORT_NEXT = { recent = "kills", kills = "value", value = "recent" }
local SORT_LABEL = { recent = "Sort: Recent", kills = "Sort: Kills", value = "Sort: Gold" }

----------------------------------------------------------------------
-- What the tabs show
----------------------------------------------------------------------

local function topDrops(items, n)
    local parts = {}
    for i = 1, min(n, #items) do
        parts[i] = items[i].n .. " " .. ns.ItemName(items[i].id)
    end
    return table.concat(parts, ", ")
end

local function mobDetail(m)
    local G = kit().GREY
    local lines = {}
    lines[#lines + 1] = "Worth per kill: " .. ns.Money(m.perKill) .. G .. "   (" .. ns.Money(m.value) .. " in all)|r"
    if #m.zones > 0 then
        local z = {}
        for i, e in ipairs(m.zones) do
            z[i] = e.name .. (#m.zones > 1 and (" " .. e.n) or "")
        end
        lines[#lines + 1] = "Where: " .. table.concat(z, ", ")
    end
    if m.coin > 0 then
        lines[#lines + 1] = "Coin: " .. ns.Money(m.coin)
    end
    if m.good > 0 then
        local every = max(1, floor(m.k / m.good + 0.5))
        lines[#lines + 1] = "Green or better: " .. m.good .. G .. (every == 1 and " (about every kill)|r" or (" (about 1 in " .. every .. " kills)|r"))
    end
    lines[#lines + 1] = "Kills since your last green or better: " .. m.since
    local life = m.life
    lines[#lines + 1] = G .. "All time: " .. plural(life.k or 0, "kill") .. ", " .. ns.Money(life.v or 0) .. " looted"
        .. ((life.good or 0) > 0 and (", " .. life.good .. " green or better") or "") .. "|r"
    return table.concat(lines, "\n")
end

-- The row of drops under a mob: each item and how often it drops per kill.
local function dropChips(m)
    local chips = {}
    for _, d in ipairs(m.drops) do
        local tip = {
            "Dropped from " .. d.d .. " of " .. plural(m.k, "kill") .. " (" .. pct(d.rate) .. ")",
            pct(d.share) .. " of everything " .. m.name .. " has dropped this trip",
        }
        if d.lifeRate and (m.life.k or 0) > m.k then
            tip[#tip + 1] = "All time: " .. pct(d.lifeRate) .. " over " .. plural(m.life.k, "kill")
        end
        if d.n > 0 then
            tip[#tip + 1] = "You looted " .. d.n .. ", worth " .. ns.StripCodes(ns.Money(d.v)) .. " each"
        end
        chips[#chips + 1] = { id = d.id, text = pct(d.rate), tip = tip }
    end
    return chips
end

local function buildKills()
    local K = kit()
    local rows = {}
    local s = ns.TrackerSummary and ns.TrackerSummary()
    if not s then
        K.Tx(rows, nil, "Start a session, then go farm: kills, loot and gold per hour are counted as you go. Quests aren't counted.")
        return rows
    end
    K.Hd(rows, plural(s.kills, "kill") .. (s.active > 60 and (K.GREY .. "  " .. floor(s.kills / s.active * 3600 + 0.5) .. "/hr|r") or ""),
        "streak " .. s.streak .. K.GREY .. ", best " .. s.best .. "|r")
    -- Each mob is a dropdown: click it for every item it dropped this trip.
    for _, m in ipairs(ns.TrackerMobs(view.sort)) do
        local name = m.name
        local open = view.open[name]
        rows[#rows + 1] = { icon = m.drops[1] and ns.Icon(m.drops[1].id) or SKULL,
            title = K.GREY .. (open and "- " or "+ ") .. "|r" .. (open and "|cffffd100" or "") .. name .. "|r" .. K.GREY .. " x" .. m.k .. "|r",
            sub = #m.drops > 0 and (#m.drops == 1 and "1 kind of drop" or (#m.drops .. " kinds of drop")) or "no drops yet",
            r2 = ns.Money(m.perKill) .. K.GREY .. "/kill|r", r1 = ns.Money(m.value),
            tipTitle = name, tip = function() return { mobDetail(m), " ", K.GREY .. "Click to show or hide its loot.|r" } end,
            onClick = function()
                view.open[name] = not view.open[name] or nil
                ns.RefreshTrackerWindow(true)
            end }
        if open then
            for _, d in ipairs(m.drops) do
                local line = priceLine(d.id)
                local tip = dropChips({ drops = { d }, k = m.k, name = m.name, life = m.life })[1].tip
                rows[#rows + 1] = { id = d.id,
                    title = "   " .. ns.ItemName(d.id) .. K.GREY .. "  " .. pct(d.rate) .. " of kills|r",
                    sub = "   " .. (d.n > 0 and ("Looted " .. d.n .. "  ·  ") or "") .. line,
                    r1 = ns.Money(d.v), r2 = K.GREY .. "each|r", tipTitle = ns.ItemName(d.id), tip = tip, onClick = false }
            end
            if #m.drops == 0 then
                K.Tx(rows, nil, "Nothing dropped yet.")
            end
            K.Tx(rows, nil, mobDetail(m))
        end
    end
    local nodes = ns.TrackerNodes()
    if #nodes > 0 then
        K.Hd(rows, "Gathering", plural(s.gathers, "gather"))
        for _, e in ipairs(nodes) do
            rows[#rows + 1] = { icon = e.items[1] and ns.Icon(e.items[1].id) or PICK,
                title = e.name .. K.GREY .. " x" .. e.n .. "|r", r2 = ns.TRACK_CAT_LABEL[e.cat] or "", r1 = ns.Money(e.value),
                tipTitle = e.name, onClick = false,
                tip = function()
                    local lines = {}
                    for _, it in ipairs(e.items) do
                        lines[#lines + 1] = { it.n .. " x " .. ns.ItemName(it.id), ns.Money(it.v) }
                    end
                    lines[#lines + 1] = " "
                    lines[#lines + 1] = K.GREY .. "All time: gathered " .. (e.life.n or 0) .. " times, " .. ns.Money(e.life.v or 0) .. "|r"
                    return lines
                end }
            if #e.items > 0 then
                local chips = {}
                for _, it in ipairs(e.items) do
                    chips[#chips + 1] = { id = it.id, text = "x" .. it.n,
                        tip = { it.n .. " from " .. plural(e.n, "gather") .. ", worth " .. ns.StripCodes(ns.Money(it.v)) } }
                end
                rows[#rows + 1] = { type = "chips", chips = chips }
            end
        end
    end
    return rows
end

local function buildLoot()
    local K = kit()
    local rows = {}
    local s = ns.TrackerSummary and ns.TrackerSummary()
    if not s then
        K.Tx(rows, nil, "Nothing looted yet - press Start first.")
        return rows
    end
    -- The same haul sold two ways: all to a vendor, or auctioned.
    K.Hd(rows, "Vendor or auction", K.GREY .. "total, per hour|r")
    rows[#rows + 1] = { icon = K.COIN, title = "Vendor it all", onClick = false,
        r2 = s.vendorPerHour and (ns.Money(s.vendorPerHour) .. K.GREY .. "/hr|r") or "", r1 = ns.Money(s.vendorTotal or 0),
        tip = { "Coin plus what shopkeepers pay for everything you looted." } }
    rows[#rows + 1] = { icon = K.AUCTION, title = "Auction it", onClick = false,
        r2 = s.auctionPerHour and (ns.Money(s.auctionPerHour) .. K.GREY .. "/hr|r") or "", r1 = ns.Money(s.auctionTotal or 0),
        tip = { "Coin plus the lowest auction price after the 5% cut;", "items with no auction price count at vendor price." } }
    K.Hd(rows, "Looted", ns.Money(s.made))
    if s.coin > 0 then
        rows[#rows + 1] = { icon = K.COIN, title = "Coin", r1 = ns.Money(s.coin), onClick = false,
            tip = { "From mobs and chests." } }
    end
    for _, it in ipairs(s.items) do
        local line, ve, ah = priceLine(it.id, it.n)
        local best = (ah and (not ve or ah > ve)) and "auction" or "vendor"
        rows[#rows + 1] = { id = it.id, title = it.n .. " x " .. ns.ItemName(it.id), sub = line,
            r2 = it.n > 1 and (ns.Money(it.v / it.n) .. K.GREY .. " ea|r") or "", r1 = ns.Money(it.v),
            tipTitle = ns.ItemName(it.id),
            tip = { it.n .. " looted",
                "Vendor: " .. (ve and ns.StripCodes(ns.Money(ve * it.n)) or "won't buy it"),
                "Auction: " .. (ah and ns.StripCodes(ns.Money(ah * it.n)) or "no price"),
                "Counted at the " .. best .. " price." } }
    end
    if #s.items == 0 and s.coin == 0 then
        K.Tx(rows, nil, "Nothing yet.")
    end
    return rows
end

local function buildMoney()
    local K = kit()
    local rows = {}
    local s = ns.TrackerSummary and ns.TrackerSummary()
    if not s then
        K.Tx(rows, nil, "Press Start first.")
        return rows
    end
    K.Hd(rows, "Real money in and out", ns.Profit(s.net))
    local inc, out = s.inc or {}, s.out or {}
    local function money(title, tip, v, sign)
        if (v or 0) > 0 then
            rows[#rows + 1] = { icon = K.COIN, title = title, tip = { tip }, onClick = false,
                r1 = sign < 0 and ("|cffff7070-" .. ns.Money(v) .. "|r") or ns.Money(v) }
        end
    end
    money("Coin looted", "From mobs and chests.", s.coin, 1)
    money("Auction sales", "Collected from your mailbox.", inc.ah, 1)
    money("Vendor sales", "Sold to shopkeepers.", inc.vendor, 1)
    money("Other mail", "Mail that wasn't an auction sale.", inc.mail, 1)
    money("Other", "Trades and anything else. Quest rewards aren't counted.", inc.other, 1)
    money("Auction house", "Purchases and deposits.", out.ah, -1)
    money("Vendors", "Purchases and repairs.", out.vendor, -1)
    money("Elsewhere", "Training, flights, postage.", out.other, -1)
    if s.cashIn == 0 and s.cashOut == 0 then
        K.Tx(rows, nil, "No money has changed hands yet.")
    end
    for i = 1, min(15, #s.sold) do
        if i == 1 then
            K.Hd(rows, "Auction sales collected", ns.Money(inc.ah or 0))
        end
        local e = s.sold[i]
        local id = ns.FindItemByName and ns.FindItemByName(e.name)
        rows[#rows + 1] = { id = id, icon = not id and K.COIN or nil, title = e.q .. " x " .. (id and ns.ItemName(id) or e.name),
            r1 = ns.Money(e.v), onClick = false }
    end
    return rows
end

local BUILD = { kills = buildKills, loot = buildLoot, money = buildMoney }

----------------------------------------------------------------------
-- The window
--
-- Idle:      one big "Start session" button.
-- Recording: time, kills, money actually earned and the estimated value of
--            what you looted, then Pause / Save trip / Reset and the tabs.
-- Paused:    the same, with Resume as the main button (it carries on).
-- "-" folds it into a narrow status strip for while you farm.
----------------------------------------------------------------------

local TITLE_H, STATS_H, ROW_H = 22, 36, 24

local function state()
    if ns.TrackerRunning and ns.TrackerRunning() then
        return "recording"
    elseif ns.TrackerSummary and ns.TrackerSummary() then
        return "paused"
    end
    return "idle"
end

local STATE_LABEL = { idle = "Idle", recording = "|cff59e659Recording|r", paused = "|cffffd100Paused|r" }

-- The summary the once-a-second tick reads. Building it walks every item,
-- mob and sale of the trip, so the tick reuses the last one and only moves
-- the clock on. It's rebuilt whenever the window refreshes (a kill, loot,
-- coin or new prices) and every 10 seconds as a safety net.
local tick, tickAt

local function freshSummary()
    tick = ns.TrackerSummary and ns.TrackerSummary()
    tickAt = GetTime()
    return tick
end

local function tickSummary()
    if not tick or GetTime() - (tickAt or 0) >= 10 then
        return freshSummary()
    end
    local secs = ns.TrackerSeconds()
    tick.secs = secs
    tick.active = min(secs, ns.TrackerActiveSeconds())
    tick.perHour = tick.active > 60 and tick.made / tick.active * 3600 or nil
    return tick
end

local function headline(s)
    s = s or freshSummary()
    if not s then
        return kit().GREY .. "Idle|r"
    end
    return ns.Duration(max(1, s.active or s.secs)) .. "  ·  " .. plural(s.kills, "kill")
        .. (state() == "paused" and "  ·  |cffffd100Paused|r"
            or s.perHour and ("  ·  |cffffd100" .. ns.Money(s.perHour) .. "/hr|r") or "")
end

local function fillStats(s)
    s = s or tick or freshSummary()
    if not s or not win then
        return
    end
    local c = win.cells
    c[1].value:SetText(ns.Duration(max(1, s.active or s.secs)))
    c[2].value:SetText(tostring(s.kills))
    c[3].value:SetText(ns.Money(s.cashIn or s.coin))
    c[4].value:SetText(ns.Money(max(0, s.made - s.coin)))
    win.rate:SetText(s.perHour and (ns.Money(s.perHour) .. kit().GREY .. " an hour|r")
        or (kit().GREY .. "gold/hr after 1 min|r"))
end

-- The window is pinned by its top-left corner, so a change in height grows
-- or shrinks it downward.
local function pin(f)
    local left, top = f:GetLeft(), f:GetTop()
    if left and top then
        f:ClearAllPoints()
        f:SetPoint("TOPLEFT", UIParent, "BOTTOMLEFT", left, top)
        ns.db.opts.trackerPos = { x = floor(left + 0.5), y = floor(top + 0.5) }
    end
end

-- Lays the window out for its state and fits it around its list: just the
-- status strip when folded, otherwise as tall as the rows need.
local function fit(st)
    local folded = ns.db.opts.trackerCollapsed and true or false
    local idle = st == "idle"
    for _, w in ipairs(win.sessionOnly) do
        w:SetShown(not folded and not idle)
    end
    win.sort:SetShown(not folded and not idle and view.tab == "kills")
    win.startBig:SetShown(not folded and idle)
    win.title:SetShown(not folded)
    win.titleIcon:SetShown(not folded)
    win.headerRule:SetShown(not folded)
    win.state:SetShown(not folded)
    win.head:SetShown(folded)
    win.compactToggle:SetShown(folded)
    win.compactReset:SetShown(folded)
    win.list.clip:SetShown(not folded)
    win.fold:SetLabel(folded and "+" or "-")
    if folded then
        win:SetSize(W, TITLE_H)
        return
    end
    local chrome = idle and (TITLE_H + ROW_H + 10) or (TITLE_H + STATS_H + ROW_H * 2 + 8)
    win.list.clip:ClearAllPoints()
    win.list.clip:SetPoint("TOPLEFT", win, "TOPLEFT", 4, -chrome)
    win.list.clip:SetPoint("BOTTOMRIGHT", win, "BOTTOMRIGHT", -4, 4)
    local listH = max(20, min(MAX_LIST, win.list.contentH or 0))
    win.list.viewW = W - 8
    win.list.viewH = listH
    win:SetSize(W, chrome + listH + 4)
    win.list:Apply()
end

function ns.RefreshTrackerWindow(keepScroll)
    if not win or not win:IsShown() then
        return
    end
    local st = state()
    if st == "recording" then
        win.dot:SetColorTexture(0.35, 0.9, 0.35, 1)
    elseif st == "paused" then
        win.dot:SetColorTexture(1, 0.82, 0, 1)
    else
        win.dot:SetColorTexture(0.45, 0.44, 0.42, 1)
    end
    win.state:SetText(STATE_LABEL[st])
    local s = freshSummary()
    win.head:SetText(headline(s))
    win.start:SetLabel(st == "paused" and "Resume" or "Pause")
    win.start:SetPrimary(st == "paused")
    win.compactToggle.play:SetShown(st ~= "recording")
    win.compactToggle.pause:SetShown(st == "recording")
    win.compactToggle.tip = st == "recording" and "Pause farming session"
        or st == "paused" and "Resume farming session" or "Start farming session"
    win.sort:SetLabel(SORT_LABEL[view.sort])
    for key, b in pairs(win.tabs) do
        b:SetOn(key == view.tab)
    end
    fillStats(s)
    if not ns.db.opts.trackerCollapsed then
        local ok, rows = pcall(BUILD[view.tab])
        if not ok then
            ns.Err("tracker-" .. view.tab, rows)
            rows = { { type = "text", text = "Something went wrong here. Type /gold debug for the details." } }
        end
        win.list.viewW = W - 8
        win.list:SetRows(rows, keepScroll)
    end
    fit(st)
end

local function create()
    local K = kit()
    local C = K.C
    local f = CreateFrame("Frame", "ForeverGoldTracker", UIParent)
    f:SetSize(W, 120)
    -- Its size (2026-11-26), set from Forever UI's Edit Mode handle; the
    -- saved position is in the window's own (scaled) units, so the size
    -- goes on first.
    local scale = tonumber(ns.db.opts.trackerScale)
    if scale and scale > 0 then f:SetScale(scale) end
    local function place()
        f:ClearAllPoints()
        local pos = ns.db.opts.trackerPos
        if type(pos) == "table" and pos.x and pos.y then
            f:SetPoint("TOPLEFT", UIParent, "BOTTOMLEFT", pos.x, pos.y)
        else
            f:SetPoint("TOPRIGHT", UIParent, "TOPRIGHT", -80, -220)
        end
    end
    place()
    -- What Forever UI's Edit Mode handle calls to move and resize it.
    f.fuiExternal = {
        save = function() pin(f) end,
        getScale = function() return tonumber(ns.db.opts.trackerScale) or 1 end,
        setScale = function(s)
            local left, top, old = f:GetLeft(), f:GetTop(), f:GetScale()
            f:SetScale(s)
            ns.db.opts.trackerScale = math.abs(s - 1) > 0.001 and s or nil
            if left and top then
                -- keep the top-left corner on the same spot of the screen
                f:ClearAllPoints()
                f:SetPoint("TOPLEFT", UIParent, "BOTTOMLEFT", left * old / s, top * old / s)
                pin(f)
            end
        end,
        reset = function()
            ns.db.opts.trackerPos, ns.db.opts.trackerScale = nil, nil
            f:SetScale(1)
            place()
        end,
    }
    f:SetFrameStrata("MEDIUM")
    f:EnableMouse(true)
    f:SetMovable(true)
    f:SetClampedToScreen(true)
    f:RegisterForDrag("LeftButton")
    f:SetScript("OnDragStart", f.StartMoving)
    f:SetScript("OnDragStop", function(self)
        self:StopMovingOrSizing()
        pin(self)
    end)
    K.skin(f)

    -- Use the window's single translucent backing throughout; a restrained
    -- rule separates the header when expanded without doubling the bottom
    -- edge of the folded strip.
    f.headerRule = K.tex(f, "BORDER", C.goldEdge[1], C.goldEdge[2], C.goldEdge[3], 0.35)
    f.headerRule:SetPoint("TOPLEFT", 1, -(TITLE_H - 1))
    f.headerRule:SetPoint("TOPRIGHT", -1, -(TITLE_H - 1))
    f.headerRule:SetHeight(1)
    f.dot = K.tex(f, "ARTWORK", 0.45, 0.44, 0.42, 1)
    f.dot:SetSize(7, 7)
    f.dot:SetPoint("TOPLEFT", 8, -8)
    f.titleIcon = f:CreateTexture(nil, "ARTWORK")
    f.titleIcon:SetSize(14, 14)
    f.titleIcon:SetPoint("TOPLEFT", 19, -4)
    f.titleIcon:SetTexture(PICK)
    f.title = K.label(f, "GameFontNormal", "Farming Session")
    f.title:SetTextColor(C.head[1], C.head[2], C.head[3])
    f.title:SetPoint("LEFT", f.titleIcon, "RIGHT", 4, 0)
    f.title:SetWordWrap(false)
    local close = K.closeButton(f, 16, 16, function() f:Hide() end)
    close:SetPoint("TOPRIGHT", -3, -3)
    f.fold = K.button(f, "", 16, 16, function()
        ns.db.opts.trackerCollapsed = not ns.db.opts.trackerCollapsed or nil
        ns.RefreshTrackerWindow(true)
    end)
    f.fold:SetPoint("RIGHT", close, "LEFT", -2, 0)
    -- Drawn gold "-" / "+" lines, the same as the damage meter's and the
    -- dungeon tracker's fold buttons (a text "-" sat off-center).
    f.fold.minus = K.tex(f.fold, "OVERLAY", C.head[1], C.head[2], C.head[3], 1)
    f.fold.minus:SetSize(8, 2)
    f.fold.minus:SetPoint("CENTER")
    f.fold.plus = K.tex(f.fold, "OVERLAY", C.head[1], C.head[2], C.head[3], 1)
    f.fold.plus:SetSize(2, 8)
    f.fold.plus:SetPoint("CENTER")
    function f.fold:SetLabel(t)
        self.plus:SetShown(t == "+")
    end
    f.compactReset = K.button(f, "", 16, 16, function()
        ns.TrackerReset()
        ns.RefreshTrackerWindow(true)
    end)
    f.compactReset:SetPoint("RIGHT", f.fold, "LEFT", -2, 0)
    local resetIcon = f.compactReset:CreateTexture(nil, "OVERLAY")
    resetIcon:SetSize(16, 16)
    resetIcon:SetPoint("CENTER")
    resetIcon:SetTexture(ART .. "farming-reset.tga")
    f.compactReset.tip = "Reset farming session"
    f.compactToggle = K.button(f, "", 16, 16, function()
        ns.TrackerToggle()
        ns.RefreshTrackerWindow(true)
    end)
    f.compactToggle:SetPoint("RIGHT", f.compactReset, "LEFT", -2, 0)
    f.compactToggle.play = f.compactToggle:CreateTexture(nil, "OVERLAY")
    f.compactToggle.play:SetSize(16, 16)
    f.compactToggle.play:SetPoint("CENTER")
    f.compactToggle.play:SetTexture(ART .. "farming-play.tga")
    -- Two gold bars.
    f.compactToggle.pause = CreateFrame("Frame", nil, f.compactToggle)
    f.compactToggle.pause:SetAllPoints()
    for _, x in ipairs({ -3, 3 }) do
        local bar = K.tex(f.compactToggle.pause, "OVERLAY", C.head[1], C.head[2], C.head[3], 1)
        bar:SetSize(2, 8)
        bar:SetPoint("CENTER", x, 0)
    end
    for _, control in ipairs({ f.compactToggle, f.compactReset }) do
        control:SetScript("OnEnter", function(self)
            GameTooltip:SetOwner(self, "ANCHOR_TOP")
            GameTooltip:SetText(self.tip, 1, 0.82, 0)
            GameTooltip:Show()
        end)
        control:SetScript("OnLeave", function() GameTooltip:Hide() end)
    end
    f.state = K.label(f, "GameFontHighlightSmall")
    f.state:SetPoint("RIGHT", f.fold, "LEFT", -6, 0)
    f.state:SetJustifyH("RIGHT")
    f.title:SetPoint("RIGHT", f.state, "LEFT", -6, 0)
    -- The folded strip's one line.
    f.head = K.label(f, "GameFontHighlightSmall")
    f.head:SetPoint("LEFT", f.dot, "RIGHT", 6, 0)
    f.head:SetPoint("RIGHT", f.compactToggle, "LEFT", -4, 0)
    f.head:SetWordWrap(false)

    f.sessionOnly = {}
    local function session(w)
        f.sessionOnly[#f.sessionOnly + 1] = w
        return w
    end

    f.startBig = K.button(f, "Start session", W - 8, ROW_H, function() ns.TrackerToggle() end)
    f.startBig:SetPoint("TOPLEFT", 4, -(TITLE_H + 6))
    f.startBig:SetPrimary(true)

    -- What matters while you farm: real money apart from the estimate.
    f.cells = {}
    local cellW = floor((W - 8) / 4)
    -- Short captions, each clipped to its own cell, so they can't run into
    -- the next one at a large UI scale. The tooltip on each says it in full.
    local CAPS = {
        { "Time", "Farming time: the clock stops 3 minutes after your last kill, loot, gather or coin, and doesn't run in cities or inns." },
        { "Kills", "Mobs you've killed this session." },
        { "Earned", "Money actually earned: coin looted plus vendor and auction sales." },
        { "Loot, est.", "Estimated value of the items you've looted (not sold yet)." },
    }
    for i, cap in ipairs(CAPS) do
        local cell = session(CreateFrame("Frame", nil, f))
        cell:SetSize(cellW, STATS_H - 4)
        cell:SetPoint("TOPLEFT", 4 + (i - 1) * cellW, -(TITLE_H + 3))
        if i > 1 then
            cell.separator = K.tex(cell, "BORDER", C.goldEdge[1], C.goldEdge[2], C.goldEdge[3], 0.25)
            cell.separator:SetPoint("TOPLEFT", 0, -3)
            cell.separator:SetPoint("BOTTOMLEFT", 0, 3)
            cell.separator:SetWidth(1)
        end
        cell.caption = K.label(cell, "GameFontDisableSmall", cap[1])
        cell.caption:SetTextColor(0.639, 0.584, 0.467)
        cell.caption:SetPoint("TOPLEFT", 4, -2)
        cell.caption:SetWidth(cellW - 6)
        cell.caption:SetWordWrap(false)
        cell.caption:SetJustifyH("LEFT")
        cell:EnableMouse(true)
        cell:SetScript("OnEnter", function(self)
            GameTooltip:SetOwner(self, "ANCHOR_TOP")
            GameTooltip:SetText(cap[1], 1, 0.82, 0)
            GameTooltip:AddLine(cap[2], 1, 1, 1, true)
            GameTooltip:Show()
        end)
        cell:SetScript("OnLeave", function() GameTooltip:Hide() end)
        cell.value = K.label(cell, "GameFontHighlight")
        cell.value:SetTextColor(C.text[1], C.text[2], C.text[3])
        cell.value:SetPoint("TOPLEFT", 4, -15)
        cell.value:SetWidth(cellW - 6)
        cell.value:SetWordWrap(false)
        f.cells[i] = cell
    end
    local rule = session(CreateFrame("Frame", nil, f))
    rule:SetPoint("TOPLEFT", 4, -(TITLE_H + STATS_H))
    rule:SetPoint("TOPRIGHT", -4, -(TITLE_H + STATS_H))
    rule:SetHeight(1)
    K.tex(rule, "BORDER", C.edge[1], C.edge[2], C.edge[3], 0.6):SetAllPoints()

    local y = -(TITLE_H + STATS_H + 4)
    f.start = session(K.button(f, "Pause", 58, 18, function() ns.TrackerToggle() end))
    f.start:SetPoint("TOPLEFT", 4, y)
    f.save = session(K.button(f, "Save trip", 62, 18, function() ns.StopSession() end))
    f.save:SetPoint("LEFT", f.start, "RIGHT", 3, 0)
    f.reset = session(K.button(f, "Reset", 46, 18, function() ns.TrackerReset() end))
    f.reset:SetPoint("LEFT", f.save, "RIGHT", 3, 0)
    f.rate = session(K.label(f, "GameFontHighlightSmall"))
    -- Fills the gap right of Reset and no further, so it shortens instead
    -- of sliding under the buttons.
    f.rate:SetPoint("TOPRIGHT", -6, y - 3)
    f.rate:SetPoint("LEFT", f.reset, "RIGHT", 6, 0)
    f.rate:SetJustifyH("RIGHT")
    f.rate:SetWordWrap(false)

    f.tabs = {}
    local x = 4
    local function tabIcon(b, path)
        b.icon = b:CreateTexture(nil, "ARTWORK")
        b.icon:SetSize(12, 12)
        b.icon:SetPoint("LEFT", 2, 0)
        b.icon:SetTexture(path)
        b.text:ClearAllPoints()
        b.text:SetPoint("LEFT", b.icon, "RIGHT", 1, 0)
        b.text:SetPoint("RIGHT", -1, 0)
        b.text:SetJustifyH("CENTER")
    end
    for _, t in ipairs({ { "kills", "Kills", SKULL, 45 }, { "loot", "Loot", ART .. "bag-inventory.tga", 45 },
        { "money", "Money", ART .. "gold-coin.tga", 57 } }) do
        local key = t[1]
        local b = session(K.button(f, t[2], t[4], 18, function()
            view.tab = key
            ns.RefreshTrackerWindow()
        end))
        tabIcon(b, t[3])
        b:SetPoint("TOPLEFT", x, y - ROW_H)
        f.tabs[key] = b
        x = x + t[4] + 3
    end
    -- The full dashboard, in the main window.
    f.stats = session(K.button(f, "Stats", 45, 18, function()
        if ns.ShowMain then
            ns.ShowMain()
        end
        ns.ShowTab("farming")
    end))
    tabIcon(f.stats, ART .. "farming-stats.tga")
    f.stats:SetPoint("TOPLEFT", x, y - ROW_H)
    f.sort = K.button(f, "Sort: Recent", 74, 18, function()
        view.sort = SORT_NEXT[view.sort] or "recent"
        ns.RefreshTrackerWindow()
    end)
    f.sort:SetPoint("TOPRIGHT", -4, y - ROW_H)

    f.list = K.createList(f)
    f.list.compact = true
    f.list.rightW = 64
    f.list.right2W = 74

    -- The clock and the numbers tick every second. It looks four times a
    -- second and redraws when the second changes, so none is skipped.
    local since, shownAct, shownSecs = 0, nil, nil
    f:SetScript("OnUpdate", function(_, elapsed)
        since = since + elapsed
        if since >= 0.25 then
            since = 0
            if ns.TrackerActiveSeconds() == shownAct and ns.TrackerSeconds() == shownSecs then
                return
            end
            local s = tickSummary()
            shownAct, shownSecs = ns.TrackerActiveSeconds(), ns.TrackerSeconds()
            f.head:SetText(headline(s))
            fillStats(s)
        end
    end)
    f:SetScript("OnShow", function()
        ns.db.opts.trackerShown = true
        ns.Guard("tracker-window", ns.RefreshTrackerWindow)()
    end)
    f:SetScript("OnHide", function()
        ns.db.opts.trackerShown = false
    end)
    f:Hide()
    return f
end

function ns.ShowTrackerWindow()
    if not ns.UIKit then
        return
    end
    if not win then
        win = create()
    end
    win:Show()
end

function ns.ToggleTrackerWindow()
    if win and win:IsShown() then
        win:Hide()
    else
        ns.ShowTrackerWindow()
    end
    if ns.RefreshUI then
        ns.RefreshUI(true)
    end
end

function ns.TrackerWindowShown()
    return win and win:IsShown() and true or false
end

ns.TrackerUI = { view = view }

----------------------------------------------------------------------
-- Keeping it up to date
----------------------------------------------------------------------

ns.Listen("READY", function()
    -- Open again if it was open last time, or if a trip is running.
    if ns.db.opts.trackerShown or (ns.TrackerRunning and ns.TrackerRunning()) then
        ns.Guard("tracker-window", ns.ShowTrackerWindow)()
    end
end)

local wasRunning = false
ns.Listen("SESSION", function()
    local running = ns.TrackerRunning and ns.TrackerRunning()
    -- Starting the tracker brings the window up.
    if running and not wasRunning and not ns.TrackerWindowShown() then
        ns.Guard("tracker-window", ns.ShowTrackerWindow)()
    end
    wasRunning = running
    ns.Later("tracker-window", 0.2, function() ns.RefreshTrackerWindow(true) end)
end)

for _, msg in ipairs({ "PRICES_UPDATED", "ITEMS_UPDATED" }) do
    ns.Listen(msg, function()
        ns.Later("tracker-window", 0.5, function() ns.RefreshTrackerWindow(true) end)
    end)
end
