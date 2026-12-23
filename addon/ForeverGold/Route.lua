-- Forever Gold - where you are, and routes through where you killed a mob
--
-- Farming.lua hands over the places you've killed a mob; this builds a short
-- loop through them and guides you round it with an arrow (UI.lua) and the
-- game's own map waypoint.
--
-- The gathering side (recorded herb, ore, fishing and chest spots, the map
-- and minimap pins, friends' spots, the Routes page and the loot beams) was
-- taken out in 1.12.21. Spots recorded before that are left in the saved
-- file, unused.

local _, ns = ...
local sqrt, floor = math.sqrt, math.floor

----------------------------------------------------------------------
-- Where am I?
----------------------------------------------------------------------

function ns.PlayerMapPos(mapID)
    if not C_Map or not C_Map.GetBestMapForUnit then
        return nil
    end
    mapID = mapID or ns.try(C_Map.GetBestMapForUnit, "player")
    if not mapID then
        return nil
    end
    local pos = ns.try(C_Map.GetPlayerMapPosition, mapID, "player")
    if not pos or not pos.GetXY then
        return nil
    end
    local x, y = pos:GetXY()
    if not x or not y or (x == 0 and y == 0) then
        return nil
    end
    return mapID, x, y
end

function ns.MapName(mapID)
    local info = C_Map and ns.try(C_Map.GetMapInfo, mapID)
    return (type(info) == "table" and info.name) or ("Map " .. tostring(mapID))
end

-- Map position -> world position in yards (north, west), when the client
-- can tell us.
local function worldPos(mapID, x, y)
    if not (C_Map and C_Map.GetWorldPosFromMapPos and CreateVector2D) then
        return nil
    end
    local ok, _, pos = pcall(C_Map.GetWorldPosFromMapPos, mapID, CreateVector2D(x, y))
    if ok and pos and pos.GetXY then
        return pos:GetXY()
    end
    return nil
end

----------------------------------------------------------------------
-- What a cast gathers (the loot tracker sorts loot by it)
----------------------------------------------------------------------

local spellKind = {}
local function gatherKind(spellID)
    if ns.Secret(spellID) or not spellID then
        return nil
    end
    local known = spellKind[spellID]
    if known ~= nil then
        return known or nil
    end
    local name = C_Spell and ns.try(C_Spell.GetSpellName, spellID)
    local kind = false
    if type(name) == "string" then
        local l = name:lower()
        -- Find Herbs / Find Minerals only switch on minimap tracking: no node.
        if l:find("^find ") or l:find("^track ") then
            kind = false
        elseif l == "mining" or l:find("^mining") then
            kind = "ore"
        elseif l:find("herb") then
            kind = "herb"
        elseif l == "fishing" then
            kind = "fish"
        elseif l == "skinning" then
            kind = "skin"
        elseif l:find("^opening") then
            kind = "open" -- chests, but also doors and quest objects: the target's name decides
        end
    end
    spellKind[spellID] = kind
    return kind or nil
end

-- "ore" | "herb" | "fish" | "skin" | "open" | nil
ns.GatherKind = gatherKind

----------------------------------------------------------------------
-- Building a route
--
-- "Visit every spot once and come back to the start, walking as little as
-- possible." Start by always walking to the nearest unvisited spot, then
-- repeatedly untangle any two legs that cross (the classic 2-opt trick).
-- Map coordinates are squashed (maps are 1.5 times wider than tall), so x
-- distances are stretched to match.
----------------------------------------------------------------------

local ASPECT = 1.5
local MAX_STOPS = 300

local function dist(a, b)
    local dx, dy = (a.x - b.x) * ASPECT, a.y - b.y
    return sqrt(dx * dx + dy * dy)
end

-- A loop through a list of points ({ x =, y =, k =, n = }).
function ns.PlanRouteThrough(mapID, pts)
    if #pts < 2 then
        return nil, "I need at least two spots for a loop."
    end
    if #pts > MAX_STOPS then
        table.sort(pts, function(a, b) return (a.c or 1) > (b.c or 1) end)
        for i = #pts, MAX_STOPS + 1, -1 do
            pts[i] = nil
        end
    end

    -- Nearest-neighbour tour, starting from the spot closest to the player.
    local n = #pts
    local _, px, py = ns.PlayerMapPos(mapID)
    local here = { x = px or pts[1].x, y = py or pts[1].y }
    local used, tour = {}, {}
    local cur = here
    for step = 1, n do
        local best, bestD
        for i = 1, n do
            if not used[i] then
                local d = dist(cur, pts[i])
                if not bestD or d < bestD then
                    best, bestD = i, d
                end
            end
        end
        used[best] = true
        tour[step] = pts[best]
        cur = pts[best]
    end

    -- 2-opt: reverse a stretch whenever that makes the loop shorter.
    local improved, passes = true, 0
    while improved and passes < 8 do
        improved = false
        passes = passes + 1
        for i = 1, n - 1 do
            for j = i + 1, n do
                local a, b = tour[i], tour[i + 1]
                local c, d = tour[j], tour[(j % n) + 1]
                if a ~= d and b ~= c then
                    local delta = dist(a, c) + dist(b, d) - dist(a, b) - dist(c, d)
                    if delta < -1e-7 then
                        local lo, hi = i + 1, j
                        while lo < hi do
                            tour[lo], tour[hi] = tour[hi], tour[lo]
                            lo, hi = lo + 1, hi - 1
                        end
                        improved = true
                    end
                end
            end
        end
    end

    -- Begin at the stop nearest you.
    local first, firstD = 1, nil
    for i = 1, n do
        local d = dist(here, tour[i])
        if not firstD or d < firstD then
            first, firstD = i, d
        end
    end

    -- Straight-line length, in map units and (when the game can convert)
    -- in yards.
    local length, yards = 0, 0
    for i = 1, n do
        local a, b = tour[i], tour[(i % n) + 1]
        length = length + dist(a, b)
        if yards then
            local an, aw = worldPos(mapID, a.x, a.y)
            local bn, bw = worldPos(mapID, b.x, b.y)
            if an and bn then
                yards = yards + sqrt((an - bn) ^ 2 + (aw - bw) ^ 2)
            else
                yards = nil
            end
        end
    end
    if yards and yards <= 0 then
        yards = nil
    end

    return { map = mapID, pts = tour, i = first, first = first, n = n, length = length,
        yards = yards, visited = 0 }
end

-- Follow a planned loop: the arrow, the map pin and the progress count.
function ns.StartRoute(plan)
    if not plan then
        return nil
    end
    if ns.route then
        ns.StopRoute()
    end
    plan.i, plan.visited, plan.paused = plan.first or plan.i or 1, 0, nil
    ns.route = plan
    ns.SetRouteWaypoint()
    ns.Fire("ROUTE")
    return ns.route
end

-- Pausing keeps your place but stops the arrow and the auto-advance.
function ns.PauseRoute(paused)
    local r = ns.route
    if not r then
        return
    end
    r.paused = paused and true or nil
    if paused then
        if r.usedWaypoint and C_Map and C_Map.ClearUserWaypoint then
            pcall(C_Map.ClearUserWaypoint)
        end
    else
        ns.SetRouteWaypoint()
    end
    ns.Fire("ROUTE")
end

-- Which stop you're on, counting from where you started: 1..n, plus laps.
function ns.RouteProgress(r)
    r = r or ns.route
    if not r then
        return nil
    end
    local v = r.visited or 0
    return (v % r.n) + 1, r.n, floor(v / r.n) + 1
end

----------------------------------------------------------------------
-- Following a route
----------------------------------------------------------------------

-- Puts the game's map pin on a spot and tracks it. Returns true if it worked.
function ns.SetWaypoint(map, x, y)
    if not (map and x and y and C_Map and C_Map.SetUserWaypoint and UiMapPoint and UiMapPoint.CreateFromCoordinates) then
        return false
    end
    if C_Map.CanSetUserWaypointOnMap and not ns.try(C_Map.CanSetUserWaypointOnMap, map) then
        return false
    end
    return pcall(function()
        C_Map.SetUserWaypoint(UiMapPoint.CreateFromCoordinates(map, x, y))
        if C_SuperTrack and C_SuperTrack.SetSuperTrackedUserWaypoint then
            C_SuperTrack.SetSuperTrackedUserWaypoint(true)
        end
    end) and true or false
end

function ns.SetRouteWaypoint()
    local r = ns.route
    if not r or r.paused or not ns.db.opts.waypoint then
        return
    end
    if not (C_Map and C_Map.SetUserWaypoint and UiMapPoint and UiMapPoint.CreateFromCoordinates) then
        return
    end
    if C_Map.CanSetUserWaypointOnMap and not ns.try(C_Map.CanSetUserWaypointOnMap, r.map) then
        return
    end
    local pt = r.pts[r.i]
    local ok = pcall(function()
        C_Map.SetUserWaypoint(UiMapPoint.CreateFromCoordinates(r.map, pt.x, pt.y))
        if C_SuperTrack and C_SuperTrack.SetSuperTrackedUserWaypoint then
            C_SuperTrack.SetSuperTrackedUserWaypoint(true)
        end
    end)
    r.usedWaypoint = r.usedWaypoint or ok
end

function ns.NextStop()
    local r = ns.route
    if not r then
        return
    end
    r.i = (r.i % r.n) + 1
    r.visited = (r.visited or 0) + 1
    ns.SetRouteWaypoint()
    ns.Fire("ROUTE")
end

function ns.StopRoute()
    local r = ns.route
    if not r then
        return
    end
    if r.usedWaypoint and C_Map and C_Map.ClearUserWaypoint then
        pcall(C_Map.ClearUserWaypoint)
    end
    ns.route = nil
    ns.Fire("ROUTE")
end

-- Everything the on-screen guide needs, worked out fresh each time.
-- Returns nil when there's no route; otherwise a table:
--   name, index, count, onMap, yards (may be nil), angle (radians to turn
--   left from straight ahead; may be nil)
local ARRIVE_YARDS = 28
local ARRIVE_MAP = 0.006

function ns.RouteStatus(hops)
    hops = hops or 0
    local r = ns.route
    if not r then
        return nil
    end
    local pt = r.pts[r.i]
    local step, _, lap = ns.RouteProgress(r)
    local st = { name = pt.n or "Next spot", index = r.i, count = r.n,
        step = step, lap = lap, paused = r.paused, zone = ns.MapName(r.map) }
    if r.paused then
        return st
    end
    local _, px, py = ns.PlayerMapPos(r.map)
    if not px then
        st.onMap = false
        return st
    end
    st.onMap = true
    local facing = ns.try(GetPlayerFacing)
    local pn, pw = worldPos(r.map, px, py)
    local tn, tw = worldPos(r.map, pt.x, pt.y)
    local arrived
    if pn and tn then
        local dn, dw = tn - pn, tw - pw
        st.yards = sqrt(dn * dn + dw * dw)
        if facing then
            st.angle = math.atan2(dw, dn) - facing
        end
        arrived = st.yards < ARRIVE_YARDS
    else
        -- No yard conversion available: work in map units instead.
        local dx, dy = (pt.x - px) * ASPECT, pt.y - py
        if facing then
            st.angle = math.atan2(-dx, -dy) - facing
        end
        arrived = sqrt(dx * dx + dy * dy) < ARRIVE_MAP
    end
    -- (hops stops this going round forever when every stop is within reach.)
    if arrived and hops < r.n then
        ns.NextStop()
        return ns.RouteStatus(hops + 1)
    end
    return st
end

----------------------------------------------------------------------
-- The loot beams switched on some of the game's interact settings and kept
-- what they were. With the beams gone, those go back once.
----------------------------------------------------------------------

local function restoreSettings()
    local old = ns.db and ns.db.beamCVars
    if type(old) ~= "table" or not SetCVar or (InCombatLockdown and InCombatLockdown()) then
        return
    end
    -- Forever UI's herb and ore sparkles need the same settings: leave those on.
    local glow = type(ForeverUIDB) == "table" and type(ForeverUIDB.nodeGlowState) == "table"
        and ForeverUIDB.nodeGlowState.nodeGlowCVars
    for name, value in pairs(old) do
        if not glow or name == "SoftTargetIconInteract" then
            pcall(SetCVar, name, value)
        end
    end
    ns.db.beamCVars = nil
end
ns.Listen("READY", restoreSettings)
ns.On("PLAYER_REGEN_ENABLED", restoreSettings)
