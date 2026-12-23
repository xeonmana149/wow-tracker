-- Forever Gold - what your farmed loot really sold for
--
-- The tracker values loot the moment you save a trip. This keeps a short
-- log of what then happened to those items, so the website's Farming page
-- can say what a trip really earned (lib/farmSales.ts does the matching).
--
-- db.sales = newest first, { n = running number, t = when, k = kind, id, name,
--   q = how many, v = copper }:
--     k "a"  an auction sold and you took the gold. v is what the mail held:
--            the price less the house's cut, plus your deposit back. t is
--            when the mail arrived, not when you opened it.
--     k "v"  sold to a vendor
--     k "d"  a deposit paid to list it
--     k "b"  you bought some, so later sales may not be from farming (v = 0)
-- Only items one of your trips has looted are kept. Nothing here buys,
-- sells, posts or takes mail: it only watches.

local _, ns = ...

local KEEP, SEND = 800, 400
local MAIL_DAYS = 30 -- how long auction mail lasts; the game only says how much is left
local CONFIRM = 15   -- seconds for the server to answer

-- Every item your trips have looted: id -> true
local function farmed()
    local ids = {}
    for _, t in pairs(ns.db.track or {}) do
        for _, bucket in pairs(type(t) == "table" and t.loot or {}) do
            for id in pairs(bucket) do ids[id] = true end
        end
    end
    for _, s in ipairs(ns.db.sessions or {}) do
        for _, it in ipairs(s.loot or s.items or {}) do ids[it[1]] = true end
    end
    return ids
end

-- An auction mail only names the item. "Bear Cloak of the Eagle" is the
-- farmed "Bear Cloak".
local function idOf(name, ids)
    local part
    for id in pairs(ids) do
        local n = ns.ItemName(id)
        if n == name then
            return id
        elseif type(n) == "string" and n ~= "" and name:sub(1, #n + 4) == n .. " of " then
            part = id
        end
    end
    return part
end

local function log(kind, id, q, v, at)
    local db = ns.db
    db.sales = db.sales or {}
    db.salesN = (db.salesN or 0) + 1
    table.insert(db.sales, 1, { n = db.salesN, t = at or time(), k = kind, id = id, q = q, v = math.floor(v) })
    db.sales[KEEP + 1] = nil
end

----------------------------------------------------------------------
-- The mailbox: auctions sold, and things you bought
----------------------------------------------------------------------

local lastMoney
local waiting = {} -- sales whose gold is on its way

local function invoiceOf(index)
    if type(index) ~= "number" or type(GetInboxInvoiceInfo) ~= "function" then
        return
    end
    local kind, name, _, _, _, _, _, _, _, _, count = ns.try(GetInboxInvoiceInfo, index)
    return kind, name, math.max(1, tonumber(count) or 1)
end

local function noteSale(index)
    local kind, name, count = invoiceOf(index)
    if kind ~= "seller" or type(name) ~= "string" then
        return
    end
    local _, _, _, _, money, _, days = ns.try(GetInboxHeaderInfo, index)
    if (tonumber(money) or 0) <= 0 then
        return
    end
    local now = time()
    local at = tonumber(days) and math.min(now, math.floor(now - (MAIL_DAYS - days) * 86400)) or now
    waiting[#waiting + 1] = { name = name, q = count, v = money, t = at, asked = GetTime() }
end

local function noteBuy(index, a)
    if invoiceOf(index) ~= "buyer" then
        return
    end
    local _, id, _, count = ns.try(GetInboxItem, index, a or 1)
    if id and farmed()[id] then
        log("b", id, math.max(1, tonumber(count) or 1), 0)
    end
end

local function book(first, last)
    local ids = farmed()
    for _ = first, last do
        local w = table.remove(waiting, first)
        local id = idOf(w.name, ids)
        if id then
            log("a", id, w.q, w.v, w.t)
        end
    end
end

-- A sale counts once its gold is really in your bags. Two mails taken
-- together can land as one sum.
local function goldCame(delta)
    while waiting[1] and GetTime() - waiting[1].asked > CONFIRM do
        table.remove(waiting, 1)
    end
    for i, w in ipairs(waiting) do
        if w.v == delta then
            return book(i, i)
        end
    end
    local sum = 0
    for i, w in ipairs(waiting) do
        sum = sum + w.v
        if sum == delta then
            return book(1, i)
        end
    end
end

----------------------------------------------------------------------
-- Vendors: what left your bags while the shop was open. Counting the bags
-- before and after gets buybacks right too.
----------------------------------------------------------------------

local shop -- { have = { [id] = count }, got = copper vendors paid }

local function bagCounts()
    local have = {}
    if not (C_Container and C_Container.GetContainerItemInfo) then
        return have
    end
    for _, bag in ipairs(ns.Inv.BagIDs()) do
        for slot = 1, ns.Inv.NumSlots(bag) do
            local info = ns.try(C_Container.GetContainerItemInfo, bag, slot)
            if type(info) == "table" and info.itemID then
                have[info.itemID] = (have[info.itemID] or 0) + (info.stackCount or 1)
            end
        end
    end
    return have
end

local function shopDone()
    local s = shop
    shop = nil
    if not s or s.got <= 0 then
        return
    end
    local now, ids, left = bagCounts(), farmed(), s.got
    for id, n in pairs(s.have) do
        local gone = n - (now[id] or 0)
        local v = gone > 0 and ids[id] and (ns.VendorSell(id) or 0) * gone or 0
        -- Never more than the vendor paid: something you put on or used at
        -- the shop left your bags as well
        if v > 0 and v <= left then
            left = left - v
            log("v", id, gone, v)
        end
    end
end

ns.On("MERCHANT_SHOW", function()
    shop = shop or { have = bagCounts(), got = 0 }
end)

ns.On("MERCHANT_CLOSED", function()
    -- The last sale's bag change lands a moment later
    local s = shop
    C_Timer.After(0.5, ns.Guard("sales-shop", function()
        if s and shop == s then
            shopDone()
        end
    end))
end)

ns.On("PLAYER_LOGOUT", function()
    if ns.db then
        shopDone()
    end
end)

ns.On("PLAYER_MONEY", function()
    local now = ns.try(GetMoney)
    local delta = now and lastMoney and now - lastMoney or 0
    lastMoney = now or lastMoney
    if not ns.ready or delta <= 0 then
        return
    end
    if shop then
        shop.got = shop.got + delta
    elseif waiting[1] then
        goldCame(delta)
    end
end)

----------------------------------------------------------------------
-- Deposits, once the auction house says the listing is up
----------------------------------------------------------------------

local posting = {}

local function notePost(item, duration, qty, commodity)
    local AH = C_AuctionHouse
    local id = item and C_Item and C_Item.GetItemID and ns.try(C_Item.GetItemID, item)
    if not id then
        return
    end
    local v
    if commodity then
        v = ns.try(AH.CalculateCommodityDeposit, id, duration, qty)
    else
        v = ns.try(AH.CalculateItemDeposit, item, duration, qty)
    end
    posting[#posting + 1] = { id = id, q = math.max(1, tonumber(qty) or 1), v = tonumber(v) or 0, asked = GetTime() }
end

ns.On("AUCTION_HOUSE_AUCTION_CREATED", function()
    while posting[1] and GetTime() - posting[1].asked > 4 * CONFIRM do
        table.remove(posting, 1)
    end
    local p = table.remove(posting, 1)
    if ns.ready and p and p.v > 0 and farmed()[p.id] then
        log("d", p.id, p.q, p.v)
    end
end)

----------------------------------------------------------------------
-- For the website (Web.lua)
----------------------------------------------------------------------

-- { since = when this log began, log = the newest entries, have = { { id,
-- how many all your characters hold }, ... } for items your trips looted }
function ns.SalesExport()
    local db = ns.db
    local list, have = {}, {}
    for i = 1, math.min(SEND, #(db.sales or {})) do
        list[i] = db.sales[i]
    end
    for id in pairs(farmed()) do
        local n = 0
        for _, c in pairs(db.chars or {}) do
            if type(c) == "table" then
                n = n + (type(c.bags) == "table" and tonumber(c.bags[id]) or 0)
                    + (type(c.bank) == "table" and tonumber(c.bank[id]) or 0)
            end
        end
        if n > 0 then
            have[#have + 1] = { id, n }
        end
    end
    return { since = db.salesSince, log = list, have = have }
end

ns.Listen("READY", function()
    lastMoney = ns.try(GetMoney)
    ns.db.salesSince = ns.db.salesSince or time()
    if type(hooksecurefunc) ~= "function" then
        return
    end
    local function hook(where, name, fn)
        if type(where) == "table" and type(where[name]) == "function" then
            pcall(hooksecurefunc, where, name, ns.Guard("sales-hook", fn))
        end
    end
    hook(_G, "TakeInboxMoney", noteSale)
    hook(_G, "TakeInboxItem", noteBuy)
    hook(_G, "AutoLootMailItem", function(index)
        noteSale(index)
        noteBuy(index)
    end)
    hook(C_AuctionHouse, "PostItem", function(item, duration, qty) notePost(item, duration, qty, false) end)
    hook(C_AuctionHouse, "PostCommodity", function(item, duration, qty) notePost(item, duration, qty, true) end)
end)
