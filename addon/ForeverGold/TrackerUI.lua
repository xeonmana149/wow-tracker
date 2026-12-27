-- Forever Gold - the Farming Session window (was "Kills & Loot")
--
-- The kill and loot tracker in a window of its own, apart from the main
-- Forever Gold window. It keeps one size: the list scrolls inside it. Drag it
-- anywhere; "-" folds it to a small bar. It remembers where you put it and
-- whether it was open.
--
--   Kills     - every mob killed this trip, what a kill is worth and the total.
--               Click a mob for everything it dropped.
--   Gathering - the same for each vein, herb and so on
--   Loot      - everything looted, at vendor and at auction price
--   Money  - real money in and out: auction sales, vendor sales, coin, repairs
--
-- All the counting happens in Tracker.lua; this file only shows it.

local _, ns = ...
local floor, max, min = math.floor, math.max, math.min

local W, FOLD_W = 416, 286
local ART = "Interface\\AddOns\\ForeverGold\\Art\\"
local SKULL = "Interface\\AddOns\\ForeverGold\\Art\\gold-skull.tga"
local PICK = "Interface\\AddOns\\ForeverGold\\Art\\gold-gather.tga"

local win
-- sorts[tab] = { k = "recent", "name", "c1", "c2" or "c3", up = smallest first }
local view = { tab = "kills", open = {},
    sorts = { kills = { k = "recent" }, gather = { k = "c1" }, loot = { k = "c3" } } }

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

----------------------------------------------------------------------
-- What the tabs show
----------------------------------------------------------------------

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

-- What a drop's tooltip says: how often it drops from this mob.
local function dropTip(m, d)
    local tip = {
        "Dropped from " .. d.d .. " of " .. plural(m.k, "kill") .. " (" .. pct(d.rate) .. ")",
        pct(d.share) .. " of everything " .. m.name .. " has dropped this trip",
    }
    if d.lifeRate and (m.life.k or 0) > m.k then
        tip[#tip + 1] = "All time: " .. pct(d.lifeRate) .. " over " .. plural(m.life.k, "kill")
    end
    return tip
end

----------------------------------------------------------------------
-- Mob portraits: the game can draw one from a creature's display number,
-- which a (never visible) model gives once it has loaded that creature.
-- Found once per mob and kept; until then the row shows its best drop.
----------------------------------------------------------------------

local face, asking
local asked = {} -- [npc id] = already asked this login
local function askFace(lm)
    if asking or lm.disp or not lm.npc or asked[lm.npc] or not SetPortraitTextureFromCreatureDisplayID then
        return
    end
    if not face then
        local ok, m = pcall(CreateFrame, "PlayerModel", nil, win)
        if not ok or not m or not m.SetCreature or not m.GetDisplayInfo then
            asked[lm.npc] = true
            return
        end
        face = m
        m:SetSize(1, 1)
        m:SetPoint("TOPLEFT")
        m:SetAlpha(0)
        m:EnableMouse(false)
        m:SetScript("OnModelLoaded", function(self)
            local ok2, id = pcall(self.GetDisplayInfo, self)
            if asking and ok2 and type(id) == "number" and not ns.Secret(id) and id > 0 then
                asking.disp = id
                asking = nil
                ns.Later("tracker-window", 0.2, function() ns.RefreshTrackerWindow(true) end)
            end
        end)
    end
    asked[lm.npc] = true
    asking = lm
    if not pcall(face.SetCreature, face, lm.npc) then
        asking = nil
        return
    end
    C_Timer.After(2, function()
        if asking == lm then
            asking = nil
            ns.RefreshTrackerWindow(true)
        end
    end)
end

----------------------------------------------------------------------
-- Tables: Kills, Gathering and Loot are a name and three number columns.
-- Click a column's heading to sort by it, again to turn it round.
----------------------------------------------------------------------

local COLS = { -- from the list's right edge
    c1 = { right = 172, w = 48 }, c2 = { right = 88, w = 80 }, c3 = { right = 4, w = 80 },
}
local HEADS = {
    kills = { name = "Enemy", c1 = "Kills", c2 = "Per kill", c3 = "Total" },
    gather = { name = "Gathered from", c1 = "Times", c2 = "Each", c3 = "Total" },
    loot = { name = "Item", c1 = "Looted", c2 = "Vendor", c3 = "Auction" },
}

-- list = { { name =, at =, c1 =, c2 =, c3 = (numbers) }, ... }
local function sortTable(list)
    local by = view.sorts[view.tab]
    local k, up = by.k, by.up
    table.sort(list, function(a, b)
        local x, y
        if k == "recent" then
            x, y = a.at or 0, b.at or 0
        else
            x, y = a[k] or 0, b[k] or 0
        end
        if x == y then
            return a.name < b.name
        end
        if up then
            return x < y
        end
        return x > y
    end)
    return list
end

local function sortBy(k)
    local by = view.sorts[view.tab]
    if not by then
        return
    end
    if by.k == k and k ~= "recent" then
        by.up = not by.up or nil
    else
        by.k, by.up = k, (k == "name") or nil
    end
    ns.RefreshTrackerWindow()
end

-- Draws one table row: { type = "cols", icon / id / disp, title =, c = { a, b, c }, under = a line under its mob }
local function renderCols(r, d, width)
    local K = kit()
    if not r.colFs then
        r.colFs = {}
        for i = 1, 3 do
            local fs = K.label(r, "GameFontHighlightSmall")
            fs:SetJustifyH("RIGHT")
            fs:SetWordWrap(false)
            r.colFs[i] = fs
        end
    end
    local size, x = d.under and 16 or 20, d.under and 22 or 4
    r.icon:Show()
    r.icon:SetAlpha(1)
    r.icon:SetSize(size, size)
    r.icon:ClearAllPoints()
    r.icon:SetPoint("LEFT", x, 0)
    if d.disp and pcall(SetPortraitTextureFromCreatureDisplayID, r.icon, d.disp) then
        r.icon:SetTexCoord(0.15, 0.85, 0.15, 0.85) -- the middle of the round portrait
    else
        K.setIcon(r.icon, d.icon or (d.id and ns.Icon(d.id)))
    end
    if d.disp or d.id then
        r.iconEdge:ClearAllPoints()
        r.iconEdge:SetPoint("TOPLEFT", r.icon, "TOPLEFT", -1, 1)
        r.iconEdge:SetPoint("BOTTOMRIGHT", r.icon, "BOTTOMRIGHT", 1, -1)
        K.edgeFor(r.iconEdge, d.id)
        r.iconEdge:Show()
    end
    for i = 1, 3 do
        local fs, col = r.colFs[i], COLS["c" .. i]
        fs:ClearAllPoints()
        fs:SetPoint("RIGHT", -col.right, 0)
        fs:SetWidth(col.w)
        fs:SetText(d.c[i] or "")
        fs:Show()
    end
    K.setFont(r.title, d.under and "GameFontHighlightSmall" or "GameFontHighlight")
    r.title:SetPoint("LEFT", x + size + 6, 0)
    r.title:SetWidth(width - COLS.c1.right - COLS.c1.w - x - size - 10)
    r.title:SetText(d.title or "")
    return d.under and 21 or 25
end

local function noSession(rows)
    kit().Tx(rows, nil, "Start a session, then go farm: kills, loot and gold per hour are counted as you go. Quests aren't counted.")
    return rows
end

-- A mob or a node and, when it's open, what came from it.
local function toggleTitle(key, name)
    local open = view.open[key]
    return kit().GREY .. (open and "- " or "+ ") .. "|r" .. (open and "|cffffd100" or "") .. name .. (open and "|r" or "")
end

local function toggler(key)
    return function()
        view.open[key] = not view.open[key] or nil
        ns.RefreshTrackerWindow(true)
    end
end

local function buildKills(s)
    local K = kit()
    local rows = {}
    if not s then
        return noSession(rows)
    end
    local list = {}
    for i, m in ipairs(ns.TrackerMobs()) do
        list[i] = { name = m.name, at = m.at, c1 = m.k, c2 = m.perKill, c3 = m.value, m = m }
    end
    for _, e in ipairs(sortTable(list)) do
        local m = e.m
        local name = m.name
        askFace(m.life)
        rows[#rows + 1] = { type = "cols", icon = m.drops[1] and ns.Icon(m.drops[1].id) or SKULL, disp = m.life.disp,
            title = toggleTitle(name, name), c = { tostring(m.k), ns.Money(m.perKill), ns.Money(m.value) },
            tipTitle = name, tip = function() return { mobDetail(m), " ", K.GREY .. "Click to show or hide its loot.|r" } end,
            onClick = toggler(name) }
        if view.open[name] then
            for _, d in ipairs(m.drops) do
                local tip = { (priceLine(d.id)) }
                for _, line in ipairs(dropTip(m, d)) do
                    tip[#tip + 1] = line
                end
                rows[#rows + 1] = { type = "cols", under = true, id = d.id,
                    title = ns.ItemName(d.id) .. K.GREY .. "  " .. pct(d.rate) .. "|r",
                    c = { K.GREY .. "x" .. d.n .. "|r", ns.Money(d.v), ns.Money(d.v * d.n) },
                    tipTitle = ns.ItemName(d.id), tip = tip, onClick = false }
            end
            if m.coin > 0 then
                rows[#rows + 1] = { type = "cols", under = true, icon = K.COIN, title = "Coin",
                    c = { "", ns.Money(m.coin / max(1, m.k)), ns.Money(m.coin) }, onClick = false, tip = { "Per kill, and in all." } }
            end
            if #m.drops == 0 and m.coin == 0 then
                K.Tx(rows, nil, K.GREY .. "Nothing dropped yet.|r")
            end
        end
    end
    if #list == 0 then
        K.Tx(rows, nil, "No kills yet.")
    end
    return rows
end

local function buildGather(s)
    local K = kit()
    local rows = {}
    if not s then
        return noSession(rows)
    end
    local list = {}
    for i, e in ipairs(ns.TrackerNodes()) do
        list[i] = { name = e.name, c1 = e.n, c2 = e.n > 0 and e.value / e.n or 0, c3 = e.value, e = e }
    end
    for _, l in ipairs(sortTable(list)) do
        local e = l.e
        local key = "node:" .. e.name
        rows[#rows + 1] = { type = "cols", icon = not e.items[1] and PICK or nil, id = nil,
            title = toggleTitle(key, e.name), c = { tostring(e.n), ns.Money(l.c2), ns.Money(l.c3) },
            tipTitle = e.name, onClick = toggler(key),
            tip = { ns.TRACK_CAT_LABEL[e.cat] or "Gathering",
                K.GREY .. "All time: gathered " .. (e.life.n or 0) .. " times, " .. ns.Money(e.life.v or 0) .. "|r",
                " ", K.GREY .. "Click to show or hide what it gave.|r" } }
        if e.items[1] then
            rows[#rows].icon = ns.Icon(e.items[1].id)
        end
        if view.open[key] then
            for _, it in ipairs(e.items) do
                rows[#rows + 1] = { type = "cols", under = true, id = it.id, title = ns.ItemName(it.id),
                    c = { K.GREY .. "x" .. it.n .. "|r", ns.Money(it.v / max(1, it.n)), ns.Money(it.v) },
                    tipTitle = ns.ItemName(it.id), tip = { (priceLine(it.id, it.n)) }, onClick = false }
            end
        end
    end
    if #list == 0 then
        K.Tx(rows, nil, "Nothing gathered yet. Ore, herbs, skins and fish show here.")
    end
    return rows
end

local function buildLoot(s)
    local K = kit()
    local rows = {}
    if not s then
        return noSession(rows)
    end
    local list = {}
    for i, it in ipairs(s.items) do
        local _, ve, ah = priceLine(it.id, it.n)
        list[i] = { name = ns.ItemName(it.id), c1 = it.n, c2 = (ve or 0) * it.n, c3 = (ah or 0) * it.n, it = it, ve = ve, ah = ah }
    end
    local function gold(v, best)
        if v <= 0 then
            return K.GREY .. "-|r"
        end
        local text = ns.Money(v)
        return best and (text:gsub("|cffffffff", "|cffffd100")) or text
    end
    for _, l in ipairs(sortTable(list)) do
        local it = l.it
        local auction = l.c3 > l.c2
        -- The better of the two is in gold.
        rows[#rows + 1] = { type = "cols", id = it.id, title = l.name,
            c = { tostring(it.n), gold(l.c2, not auction), gold(l.c3, auction) }, tipTitle = l.name,
            tip = { it.n .. " looted" .. (it.n > 1 and ("  ·  " .. (priceLine(it.id, it.n))) or ""),
                "Vendor: " .. (l.ve and ns.StripCodes(ns.Money(l.c2)) or "won't buy it"),
                "Auction: " .. (l.ah and ns.StripCodes(ns.Money(l.c3)) or "no price"),
                "Counted as " .. ns.StripCodes(ns.Money(it.v)) .. " in the session's value." } }
    end
    if #list == 0 then
        K.Tx(rows, nil, "Nothing looted yet.")
    end
    return rows
end

local function buildMoney(s)
    local K = kit()
    local rows = {}
    if not s then
        return noSession(rows)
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

local BUILD = { kills = buildKills, gather = buildGather, loot = buildLoot, money = buildMoney }

----------------------------------------------------------------------
-- The window
--
-- Idle:      one big "Start session" button.
-- Recording: gold an hour (biggest), the session's value and the farming
--            time; the tabs; a list that scrolls; Reset on its own at the
--            left of the bottom bar, Pause and Save trip at the right.
-- Paused:    the same, with Resume in place of Pause.
-- "-" folds it into a narrow bar for while you farm.
----------------------------------------------------------------------

local TITLE_H, ROW_H = 22, 24
-- How far down each part starts, and the list's height: always the same.
local HERO_Y, SUB_Y, TAB_Y, INFO_Y, HEAD_Y, ROWS_Y = 25, 66, 86, 111, 132, 151
local FOOT_H, LIST_H = 32, 176
local FULL_H = ROWS_Y + LIST_H + FOOT_H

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

-- The line under the tabs.
local function infoText(s)
    local G = kit().GREY
    local dot = G .. "   ·   |r"
    local function hourly(n)
        return s.active > 60 and (floor(n / s.active * 3600 + 0.5) .. G .. " an hour|r" .. dot) or ""
    end
    if view.tab == "kills" then
        return hourly(s.kills) .. G .. "Streak |r" .. s.streak .. dot .. G .. "Best |r" .. s.best
    elseif view.tab == "gather" then
        return hourly(s.gathers) .. plural(s.gathers, "gather")
    elseif view.tab == "loot" then
        return G .. "Vendor it all |r" .. ns.Money(s.vendorTotal or 0) .. dot .. G .. "Auction it |r" .. ns.Money(s.auctionTotal or 0)
    end
    return ""
end

local function fillStats(s)
    s = s or tick or freshSummary()
    if not s or not win then
        return
    end
    local c = win.cells
    c[1].value:SetText(s.perHour and (ns.Money(s.perHour):gsub("|cffffffff", "|cffffd100")) or (kit().GREY .. "--|r"))
    c[2].value:SetText(ns.Money(s.made))
    c[3].value:SetText(ns.Duration(max(1, s.active or s.secs)))
    local G = kit().GREY
    win.split:SetText(G .. "Coin  |r" .. ns.Money(s.coin) .. G .. "        Loot est.  |r" .. ns.Money(max(0, s.made - s.coin)))
    win.info:SetText(infoText(s))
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

-- Lays the window out for its state. Its size never depends on the list.
local function fit(st)
    local folded = ns.db.opts.trackerCollapsed and true or false
    local idle = st == "idle"
    local full = not folded and not idle
    for _, w in ipairs(win.sessionOnly) do
        w:SetShown(full)
    end
    local heads = full and HEADS[view.tab]
    for k, h in pairs(win.heads) do
        h:SetShown(heads and true or false)
        if heads then
            local by = view.sorts[view.tab]
            local on = by.k == k
            h.text:SetText(heads[k])
            h.text:SetTextColor(on and 1 or 0.89, on and 0.95 or 0.753, on and 0.8 or 0.416)
            h.up:SetShown(on and by.up and true or false)
            h.down:SetShown(on and not by.up)
        end
    end
    win.headRule:SetShown(heads and true or false)
    win.recent:SetShown(full and view.tab == "kills")
    win.recent:SetOn(view.sorts.kills.k == "recent")
    win.info:SetShown(heads and true or false)
    win.startBig:SetShown(not folded and idle)
    win.title:SetShown(not folded)
    win.titleIcon:SetShown(not folded)
    win.headerRule:SetShown(not folded)
    win.state:SetShown(not folded)
    win.head:SetShown(folded)
    win.compactToggle:SetShown(folded)
    win.compactReset:SetShown(folded)
    win.list.clip:SetShown(not folded)
    win.grip:SetShown(not folded)
    win.fold:SetLabel(folded and "+" or "-")
    if folded then
        win:SetSize(FOLD_W, TITLE_H)
        return
    end
    local top = idle and (TITLE_H + ROW_H + 10) or (heads and ROWS_Y or INFO_Y)
    local height = idle and (top + max(20, win.list.contentH or 0) + 6) or FULL_H
    local foot = idle and 4 or FOOT_H
    win.list.clip:ClearAllPoints()
    win.list.clip:SetPoint("TOPLEFT", win, "TOPLEFT", 4, -top)
    win.list.clip:SetPoint("BOTTOMRIGHT", win, "BOTTOMRIGHT", -4, foot)
    win.list.viewW = W - 8
    win.list.viewH = height - top - foot
    win:SetSize(W, height)
    win.list:Apply()
end

-- At other sizes a 1-pixel line can fall between two pixels and vanish.
-- Drawing the lines off the pixel grid keeps them all visible.
local function soften(frame)
    if not frame.GetRegions or not frame.GetChildren then
        return
    end
    for _, t in ipairs({ frame:GetRegions() }) do
        if not t.fgSoft and t.SetSnapToPixelGrid and t.SetTexelSnappingBias then
            t.fgSoft = true
            pcall(t.SetSnapToPixelGrid, t, false)
            pcall(t.SetTexelSnappingBias, t, 0)
        end
    end
    for _, child in ipairs({ frame:GetChildren() }) do
        soften(child)
    end
end

local softRows
local function softenIfScaled()
    if ns.db.opts.trackerScale and softRows ~= #win.list.rows then
        softRows = #win.list.rows
        soften(win)
    end
end

-- Scales everything in the window, with its top left corner staying at
-- left, top (in the screen's own units).
local MIN_SCALE, MAX_SCALE = 0.5, 1.5
local function scaleTo(s, left, top)
    s = floor(max(MIN_SCALE, min(MAX_SCALE, s)) * 100 + 0.5) / 100
    win:SetScale(s)
    win:ClearAllPoints()
    win:SetPoint("TOPLEFT", UIParent, "BOTTOMLEFT", left / s, top / s)
    ns.db.opts.trackerScale = s ~= 1 and s or nil
    softenIfScaled()
    return s
end

local function corner()
    local left, top, s = win:GetLeft(), win:GetTop(), win:GetScale() or 1
    if left and top then
        return left * s, top * s
    end
end

-- Folds or opens it. The right edge stays put, so "-" and "+" are in the
-- same place.
local function toggleFold()
    local left, top, old = win:GetLeft(), win:GetTop(), win:GetWidth()
    ns.db.opts.trackerCollapsed = not ns.db.opts.trackerCollapsed or nil
    ns.RefreshTrackerWindow(true)
    if left and top then
        win:ClearAllPoints()
        win:SetPoint("TOPLEFT", UIParent, "BOTTOMLEFT", left + old - win:GetWidth(), top)
        pin(win)
    end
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
    win.start.bars:SetShown(st == "recording")
    win.start.text:ClearAllPoints()
    win.start.text:SetPoint("CENTER", st == "recording" and 7 or 0, 0)
    win.start:SetPrimary(st == "paused")
    win.compactToggle.play:SetShown(st ~= "recording")
    win.compactToggle.pause:SetShown(st == "recording")
    win.compactToggle.tip = st == "recording" and "Pause farming session"
        or st == "paused" and "Resume farming session" or "Start farming session"
    win.tabs.kills:SetLabel("Kills " .. kit().GREY .. (s and s.kills or 0) .. "|r")
    win.tabs.gather:SetLabel("Gathering " .. kit().GREY .. (s and s.gathers or 0) .. "|r")
    for key, b in pairs(win.tabs) do
        b:SetOn(key == view.tab)
    end
    fillStats(s)
    if not ns.db.opts.trackerCollapsed then
        local ok, rows = pcall(BUILD[view.tab], s)
        if not ok then
            ns.Err("tracker-" .. view.tab, rows)
            rows = { { type = "text", text = "Something went wrong here. Type /gold debug for the details." } }
        end
        win.list.viewW = W - 8
        win.list:SetRows(rows, keepScroll)
    end
    fit(st)
    softenIfScaled()
end

local function create()
    local K = kit()
    local C = K.C
    local f = CreateFrame("Frame", "ForeverGoldTracker", UIParent)
    f:SetSize(W, FULL_H)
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
    -- Solid, so it reads over any scenery.
    K.skin(f, C.bg[1], C.bg[2], C.bg[3], 1)

    -- A restrained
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
        toggleFold()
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

    -- Gold an hour first and biggest, then what it's all worth and the time.
    f.cells = {}
    local cellW = floor((W - 16) / 3)
    local CAPS = {
        { "Est. gold / hr", "What this session makes per hour of farming, at today's prices. It shows after a minute." },
        { "Session value", "Coin looted plus the estimated value of the items you've looted (not sold yet). Money that really changed hands is on the Money tab." },
        { "Time", "Farming time: the clock stops 3 minutes after your last kill, loot, gather or coin, and doesn't run in cities or inns." },
    }
    for i, cap in ipairs(CAPS) do
        local cell = session(CreateFrame("Frame", nil, f))
        cell:SetSize(cellW, 38)
        cell:SetPoint("TOPLEFT", 8 + (i - 1) * cellW, -HERO_Y)
        if i > 1 then
            cell.separator = K.tex(cell, "BORDER", C.goldEdge[1], C.goldEdge[2], C.goldEdge[3], 0.25)
            cell.separator:SetPoint("TOPLEFT", 0, -3)
            cell.separator:SetPoint("BOTTOMLEFT", 0, 1)
            cell.separator:SetWidth(1)
        end
        cell.caption = K.label(cell, "GameFontNormalSmall", cap[1])
        cell.caption:SetTextColor(C.head[1], C.head[2], C.head[3])
        cell.caption:SetPoint("TOPLEFT", 8, -2)
        cell.caption:SetWidth(cellW - 10)
        cell.caption:SetWordWrap(false)
        cell:EnableMouse(true)
        cell:SetScript("OnEnter", function(self)
            GameTooltip:SetOwner(self, "ANCHOR_TOP")
            GameTooltip:SetText(cap[1], 1, 0.82, 0)
            GameTooltip:AddLine(cap[2], 1, 1, 1, true)
            GameTooltip:Show()
        end)
        cell:SetScript("OnLeave", function() GameTooltip:Hide() end)
        cell.value = K.label(cell, "GameFontHighlightLarge")
        cell.value:SetTextColor(C.text[1], C.text[2], C.text[3])
        if i == 1 then
            local path, _, flags = cell.value:GetFont()
            if type(path) == "string" then
                pcall(cell.value.SetFont, cell.value, path, 20, flags or "")
            end
        end
        cell.value:SetPoint("BOTTOMLEFT", 8, 2)
        cell.value:SetWidth(cellW - 10)
        cell.value:SetWordWrap(false)
        f.cells[i] = cell
    end
    local function rule(y)
        local r = session(CreateFrame("Frame", nil, f))
        r:SetPoint("TOPLEFT", 8, -y)
        r:SetPoint("TOPRIGHT", -8, -y)
        r:SetHeight(1)
        K.tex(r, "BORDER", C.edge[1], C.edge[2], C.edge[3], 0.6):SetAllPoints()
        return r
    end
    rule(SUB_Y - 1)
    f.split = session(K.label(f, "GameFontHighlightSmall"))
    f.split:SetPoint("TOPLEFT", 8, -(SUB_Y + 3))
    f.split:SetPoint("TOPRIGHT", -8, -(SUB_Y + 3))
    f.split:SetJustifyH("CENTER")
    f.split:SetWordWrap(false)

    f.tabs = {}
    local x = 6
    for _, t in ipairs({ { "kills", "Kills", 76 }, { "gather", "Gathering", 104 }, { "loot", "Loot", 68 }, { "money", "Money", 70 } }) do
        local key = t[1]
        local b = session(K.button(f, t[2], t[3], 21, function()
            view.tab = key
            ns.RefreshTrackerWindow()
        end))
        b:SetPoint("TOPLEFT", x, -TAB_Y)
        f.tabs[key] = b
        x = x + t[3] + 3
    end
    -- The full dashboard, in the main window.
    f.stats = session(K.button(f, "Stats", W - 6 - x, 21, function()
        if ns.ShowMain then
            ns.ShowMain()
        end
        ns.ShowTab("farming")
    end))
    f.stats:SetPoint("TOPLEFT", x, -TAB_Y)

    f.info = K.label(f, "GameFontHighlightSmall")
    f.info:SetPoint("TOPLEFT", 10, -(INFO_Y + 4))
    f.info:SetPoint("RIGHT", f, "RIGHT", -84, 0)
    f.info:SetWordWrap(false)
    f.recent = K.button(f, "Recent", 66, 17, function() sortBy("recent") end)
    f.recent:SetPoint("TOPRIGHT", -8, -(INFO_Y + 1))

    -- The column headings. They line up with the rows' columns.
    f.heads = {}
    local listW = W - 16 -- the list, less its scrollbar
    local function arrow(h, up)
        -- A small triangle from three lines.
        local a = CreateFrame("Frame", nil, h)
        a:SetSize(7, 4)
        for i = 0, 2 do
            local t = K.tex(a, "OVERLAY", 1, 0.95, 0.8, 1)
            t:SetSize(up and 1 + i * 2 or 5 - i * 2, 1)
            t:SetPoint("TOP", 0, -i)
        end
        return a
    end
    for _, k in ipairs({ "name", "c1", "c2", "c3" }) do
        local h = CreateFrame("Button", nil, f)
        h.text = K.label(h, "GameFontNormalSmall")
        h.text:SetWordWrap(false)
        h.up, h.down = arrow(h, true), arrow(h, false)
        if k == "name" then
            h:SetSize(140, 16)
            h:SetPoint("TOPLEFT", 8, -HEAD_Y)
            h.text:SetPoint("LEFT", 2, 0)
            for _, a in ipairs({ h.up, h.down }) do a:SetPoint("LEFT", h.text, "RIGHT", 3, 0) end
        else
            local col = COLS[k]
            h:SetSize(col.w, 16)
            h:SetPoint("TOPRIGHT", f, "TOPLEFT", 4 + listW - col.right, -HEAD_Y)
            h.text:SetPoint("RIGHT", 0, 0)
            h.text:SetJustifyH("RIGHT")
            for _, a in ipairs({ h.up, h.down }) do a:SetPoint("RIGHT", h.text, "LEFT", -3, 0) end
        end
        h:SetScript("OnClick", function() sortBy(k) end)
        h:SetScript("OnEnter", function(self) self.text:SetTextColor(1, 1, 1) end)
        h:SetScript("OnLeave", function() fit(state()) end)
        f.heads[k] = h
    end
    f.headRule = K.tex(f, "BORDER", C.edge[1], C.edge[2], C.edge[3], 0.6)
    f.headRule:SetPoint("TOPLEFT", 8, -(ROWS_Y - 2))
    f.headRule:SetPoint("TOPRIGHT", -8, -(ROWS_Y - 2))
    f.headRule:SetHeight(1)

    -- The bottom bar. Reset is on its own at the far left, plain, and asks
    -- for a second click.
    rule(FULL_H - FOOT_H + 1)
    f.reset = session(K.button(f, "Reset", 84, 20, function(self)
        if self.sure then
            self.sure = nil
            self:SetLabel("Reset")
            ns.TrackerReset()
            return
        end
        local mark = {}
        self.sure = mark
        self:SetLabel("|cffff7070Click to clear|r")
        C_Timer.After(4, function()
            if self.sure == mark then
                self.sure = nil
                self:SetLabel("Reset")
            end
        end)
    end))
    f.reset:SetPoint("BOTTOMLEFT", 6, 6)
    f.reset.bg:SetAlpha(0)
    for _, e in ipairs(f.reset.edges) do e:SetAlpha(0) end
    f.reset.text:ClearAllPoints()
    f.reset.text:SetPoint("LEFT", 4, 0)
    f.save = session(K.button(f, "Save trip", 92, 21, function() ns.StopSession() end))
    f.save:SetPoint("BOTTOMRIGHT", -17, 5)
    f.save:SetPrimary(true)
    f.start = session(K.button(f, "Pause", 82, 21, function() ns.TrackerToggle() end))
    f.start:SetPoint("RIGHT", f.save, "LEFT", -6, 0)
    f.start.bars = CreateFrame("Frame", nil, f.start)
    f.start.bars:SetSize(8, 9)
    f.start.bars:SetPoint("RIGHT", f.start.text, "LEFT", -5, 0)
    for _, side in ipairs({ "LEFT", "RIGHT" }) do
        local bar = K.tex(f.start.bars, "OVERLAY", C.btnText[1], C.btnText[2], C.btnText[3], 1)
        bar:SetSize(2, 9)
        bar:SetPoint(side)
    end

    -- The corner to drag: the whole window scales, text and all.
    local grip = CreateFrame("Button", nil, f)
    f.grip = grip
    grip:SetSize(15, 15)
    grip:SetPoint("BOTTOMRIGHT", -1, 1)
    grip:SetFrameLevel((f:GetFrameLevel() or 0) + 20)
    grip:RegisterForClicks("RightButtonUp")
    grip.dots = {}
    for _, p in ipairs({ { 2, 2 }, { 6, 2 }, { 10, 2 }, { 2, 6 }, { 6, 6 }, { 2, 10 } }) do
        local t = K.tex(grip, "OVERLAY", C.goldEdge[1], C.goldEdge[2], C.goldEdge[3], 0.8)
        t:SetSize(2, 2)
        t:SetPoint("BOTTOMRIGHT", -p[1], p[2])
        grip.dots[#grip.dots + 1] = t
    end
    local function stop()
        if grip.drag then
            grip.drag = nil
            grip:SetScript("OnUpdate", nil)
            pin(f)
            GameTooltip:Hide()
        end
    end
    local function follow()
        local d = grip.drag
        if not d then
            return
        end
        if IsMouseButtonDown and not IsMouseButtonDown("LeftButton") then
            stop()
            return
        end
        -- How far the cursor is from the fixed corner, against where it began.
        local x, y = GetCursorPosition()
        local u = UIParent:GetEffectiveScale() or 1
        local dx, dy = x / u - d.left, d.top - y / u
        local along = (dx * d.dx + dy * d.dy) / (d.dx * d.dx + d.dy * d.dy)
        local s = scaleTo(d.scale * along, d.left, d.top)
        if s ~= d.shown then
            d.shown = s
            GameTooltip:SetOwner(grip, "ANCHOR_RIGHT")
            GameTooltip:SetText(floor(s * 100 + 0.5) .. "%", 1, 0.82, 0)
            GameTooltip:Show()
        end
    end
    grip:SetScript("OnMouseDown", function(_, which)
        local left, top = corner()
        if which ~= "LeftButton" or not left then
            return
        end
        local x, y = GetCursorPosition()
        local u = UIParent:GetEffectiveScale() or 1
        local dx, dy = x / u - left, top - y / u
        if dx <= 0 or dy <= 0 then
            return
        end
        grip.drag = { left = left, top = top, dx = dx, dy = dy, scale = f:GetScale() or 1 }
        grip:SetScript("OnUpdate", follow)
    end)
    grip:SetScript("OnMouseUp", stop)
    grip:SetScript("OnHide", stop)
    grip:SetScript("OnClick", function(_, which)
        local left, top = corner()
        if which == "RightButton" and left then
            scaleTo(1, left, top)
            pin(f)
        end
    end)
    grip:SetScript("OnEnter", function()
        if grip.drag then return end
        GameTooltip:SetOwner(grip, "ANCHOR_RIGHT")
        GameTooltip:SetText("Drag to resize", 1, 0.82, 0)
        GameTooltip:AddLine("Text and buttons scale with it. Right-click for normal size.", 1, 1, 1, true)
        GameTooltip:Show()
    end)
    grip:SetScript("OnLeave", function() if not grip.drag then GameTooltip:Hide() end end)

    f.list = K.createList(f)
    f.list.compact = true
    f.list.rightW = 90
    f.list.right2W = 80
    f.list.renderCols = renderCols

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
