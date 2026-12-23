-- Forever Gold - what the website gets
--
-- The WoW Forever Tracker app reads this addon's saved file and sends one
-- small part of it, ForeverGoldDB.webExport, to your account on the
-- website. That powers the Auction House "My auctions & gold" page:
--   * your auctions, so the site can tell you when you've been undercut
--   * each character's gold, so it can chart your gold over time
--   * your saved farming trips (the Track tab), and how long and how much any
--     session you haven't saved yet has made
--   * your gathering spots, which the site shares with your friends (Shared.lua)
--   * your latest auction house scan per realm and faction, so a friend whose
--     prices are older gets yours (Shared.lua) - only the prices that scan
--     read, never one that came from a friend
-- Nothing else in the saved file (prices, bags, recipes, notes) is sent.
-- The game only writes saved files at logout or /reload.

local _, ns = ...

local SCAN_SHARE_AGE = 3 * 86400

-- One realm's latest scan, packed as "id,price,listed,buyout;..." (buyout:
-- 1 = yes, 0 = bid-only, empty = not known). Only items that scan read.
function ns.ScanExport(R)
    local at = tonumber(R.lastScan)
    if not at or R.lastScanShared or time() - at > SCAN_SHARE_AGE or type(R.prices) ~= "table" then
        return nil
    end
    local parts = {}
    for id, r in pairs(R.prices) do
        if type(id) == "number" and type(r) == "table" and r.p and r.t and math.abs(r.t - at) <= 300 then
            parts[#parts + 1] = id .. "," .. math.floor(r.p) .. "," .. math.floor(r.q or 0) .. ","
                .. (r.b == true and "1" or r.b == false and "0" or "")
        end
    end
    if #parts == 0 then
        return nil
    end
    return { t = at, by = R.lastScanBy, full = R.lastScanFull and true or false, n = #parts,
        p = table.concat(parts, ";") }
end

function ns.BuildWebExport()
    local db = ns.db
    if not db then
        return
    end
    local chars = {}
    for _, c in pairs(db.chars or {}) do
        if type(c) == "table" and c.name then
            local R = c.realmKey and db.realms and db.realms[c.realmKey]
            chars[#chars + 1] = {
                name = c.name,
                faction = c.faction,
                level = c.level,
                class = c.class,
                money = c.money or 0,
                seen = c.seen or 0,
                house = R and R.marketHouse or nil,
                auctions = c.webAuctions,
            }
        end
    end
    local sessions = {}
    for i, s in ipairs(db.sessions or {}) do
        if i > 30 then
            break
        end
        -- The summary, with the best few mobs and items. The graph stays in game.
        local mobs, items = {}, {}
        for j = 1, math.min(5, #(s.mobs or {})) do
            mobs[j] = s.mobs[j]
        end
        for j = 1, math.min(8, #(s.items or {})) do
            items[j] = s.items[j]
        end
        sessions[i] = { t = s.t, secs = s.secs, act = ns.FarmSessionActive(s), v = s.v, zone = s.zone, top = s.top,
            who = s.who, kills = s.kills, cash = s.cash, name = s.name, coin = s.coin, vend = s.vend,
            sold = s.sold, spent = s.spent, mobs = mobs, items = items }
    end
    -- Sessions that aren't saved yet, one a character: only how they stand.
    local open = {}
    for guid, t in pairs(db.track or {}) do
        local c = db.chars and db.chars[guid]
        local b = type(t) == "table" and t.booked
        if b and c and c.name and (b.secs or 0) >= 60 then
            open[#open + 1] = { t = t.started, who = c.name, secs = b.secs, act = b.act, v = math.floor(b.made or 0),
                kills = b.kills, zone = ns.TrackerZone(t) or t.zone }
        end
    end
    -- Your gathering spots, shared with your friends (Shared.lua). Never
    -- friends' spots (f), and nothing when "Friends' spots" is off.
    local nodes
    if not (db.opts and db.opts.friendSpots == false) then
        nodes = {}
        for mapID, list in pairs(db.nodes or {}) do
            local out = {}
            for _, n in ipairs(type(list) == "table" and list or {}) do
                if type(n) == "table" and not n.f and n.x and n.y and n.k then
                    out[#out + 1] = { n.x, n.y, n.k, n.n or "", n.c or 1, n.t or 0 }
                end
            end
            if #out > 0 then
                nodes[tostring(mapID)] = out
            end
        end
    end
    local scans
    if not (db.opts and db.opts.shareScans == false) then
        scans = {}
        for key, R in pairs(db.realms or {}) do
            local s = type(R) == "table" and ns.ScanExport(R)
            if s then
                scans[tostring(key)] = s
            end
        end
    end
    db.webExport = { v = 1, t = time(), addon = ns.VERSION, chars = chars, sessions = sessions, open = open,
        gone = db.sessionsGone, nodes = nodes, scans = scans }
end

ns.Listen("READY", function()
    ns.BuildWebExport()
end)

ns.On("PLAYER_LOGOUT", function()
    ns.BuildWebExport()
end)
