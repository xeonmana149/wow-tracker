-- Forever Gold - what friends share: their auction house scans
--
-- Your own newest scan goes to the website with the rest of webExport
-- (Web.lua). The site keeps the newest per realm and faction, and the WoW
-- Forever Tracker app writes it into SharedNodes.lua next to this file
-- (ForeverGoldShared), which the game reads at login or /reload. (The file
-- is named after the friends' gathering spots it used to carry; those were
-- taken out in 1.12.21.)

local _, ns = ...

-- A friend's auction house scan (2026-12-01: "if its fresher from other
-- player using addon it updates ours"). The site keeps the newest scan per
-- realm and faction from everyone's uploads (Web.lua); when it's newer than
-- yours, its prices go into your price book as if you'd scanned then, and
-- "last scan" says whose it was. Items you looked up yourself since keep
-- your price. Returns how many prices it took, or nil.
function ns.MergeSharedScan()
    local shared = type(ForeverGoldShared) == "table" and ForeverGoldShared or nil
    local s = shared and type(shared.scans) == "table" and shared.scans[ns.realmKey]
    if type(s) ~= "table" or type(s.p) ~= "string" then
        return nil
    end
    local at = tonumber(s.t)
    local R = ns.R()
    if not at or at <= (R.lastScan or 0) or at > time() + 600 or at < time() - 3 * 86400 then
        return nil
    end
    local found, n = {}, 0
    for id, p, q, b in s.p:gmatch("(%d+),(%d+),(%d+),([01]?)") do
        id, p = tonumber(id), tonumber(p)
        if id and p and p > 0 then
            found[id] = { p = p, q = tonumber(q) or 0, b = (b == "1" and true) or (b == "0" and false) or nil }
            n = n + 1
        end
    end
    if n == 0 then
        return nil
    end
    ns.RecordSharedPrices(found, s.full == true, at)
    local by = type(s.by) == "string" and s.by ~= "" and s.by or "a friend"
    R.lastScan, R.lastScanBy, R.lastScanShared, R.lastScanFull = at, by, true, s.full == true or nil
    if ns.Print then
        ns.Print("prices updated from " .. by .. "'s scan (" .. (ns.Ago and ns.Ago(at) or "recent") .. ") - "
            .. (ns.Commas and ns.Commas(n) or n) .. " items.")
    end
    if ns.Fire then
        ns.Fire("SCAN_DONE")
    end
    return n
end

ns.Listen("READY", function()
    if not (ns.db and ns.db.opts and ns.db.opts.shareScans == false) then
        local ok, err = pcall(ns.MergeSharedScan)
        if not ok and ns.Err then
            ns.Err("shared scan", err)
        end
    end
end)
