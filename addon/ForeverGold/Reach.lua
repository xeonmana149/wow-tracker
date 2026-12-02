-- Closes the mailbox, auction house and bank when you walk away from them
-- (2026-12-02: "should all close automatically when I walk out of range of
-- using them"). The game doesn't always close them by itself here, and
-- Forever Gold's windows stay up until it does.
--
-- While one is open, twice a second: an NPC (auctioneer, banker) is checked
-- by the game's own interact distance; a mailbox has no unit to check, so
-- it's how far you've moved from where you opened it. Closing goes through
-- the game (CloseMail and friends), so everything else that listens for the
-- close - an unfinished send, a scan, the bank snapshot - carries on as if
-- you'd pressed the close button.
local _, ns = ...

local R = {}
ns.Reach = R

R.MOVE_YARDS = 9 -- a mailbox: this far from where you opened it
R.CHECK_EVERY = 0.5

local open = {} -- kind -> { x, y, map, npc } while open
local ticker

local function where()
    if type(UnitPosition) ~= "function" then
        return nil
    end
    local ok, y, x, _, map = pcall(UnitPosition, "player")
    if ok and type(x) == "number" and type(y) == "number" then
        return x, y, map
    end
    return nil
end

local function call(fn)
    if type(fn) == "function" then
        pcall(fn)
        return true
    end
    return false
end

local CLOSE = {
    mail = function()
        call(CloseMail)
    end,
    auction = function()
        if not (C_AuctionHouse and call(C_AuctionHouse.CloseAuctionHouse)) then
            call(CloseAuctionHouse)
        end
    end,
    bank = function()
        if not (C_Bank and call(C_Bank.CloseBankFrame)) then
            call(CloseBankFrame)
        end
    end,
    guildbank = function()
        call(CloseGuildBankFrame)
    end,
}

local function enabled()
    return not (ns.db and ns.db.opts and ns.db.opts.closeAway == false)
end

-- true: out of reach; false: in reach; nil: can't tell.
local function outOfReach(o)
    if o.npc and type(UnitExists) == "function" and type(CheckInteractDistance) == "function" then
        local okE, exists = pcall(UnitExists, "npc")
        if okE and exists then
            -- 3: about 10 yards, the closest the game will say in the open world.
            local ok, near = pcall(CheckInteractDistance, "npc", 3)
            if ok and type(near) == "boolean" then
                return not near
            end
        end
    end
    if not o.x then
        return nil
    end
    local x, y, map = where()
    if not x or map ~= o.map then
        return nil
    end
    local dx, dy = x - o.x, y - o.y
    return dx * dx + dy * dy > R.MOVE_YARDS * R.MOVE_YARDS
end

local function check()
    if not enabled() then
        return
    end
    for kind, o in pairs(open) do
        if outOfReach(o) then
            open[kind] = nil
            CLOSE[kind]()
        end
    end
end

local function stopIfIdle()
    if ticker and next(open) == nil then
        ticker:Cancel()
        ticker = nil
    end
end

local function opened(kind, npc)
    local x, y, map = where()
    open[kind] = { x = x, y = y, map = map, npc = npc }
    if not ticker and C_Timer and C_Timer.NewTicker then
        ticker = C_Timer.NewTicker(R.CHECK_EVERY, function()
            check()
            stopIfIdle()
        end)
    end
end

local function closed(kind)
    open[kind] = nil
    stopIfIdle()
end

function R.IsWatching(kind)
    return open[kind] ~= nil
end

ns.On("MAIL_SHOW", function() opened("mail", false) end)
ns.On("MAIL_CLOSED", function() closed("mail") end)
ns.On("AUCTION_HOUSE_SHOW", function() opened("auction", true) end)
ns.On("AUCTION_HOUSE_CLOSED", function() closed("auction") end)
ns.On("BANKFRAME_OPENED", function() opened("bank", true) end)
ns.On("BANKFRAME_CLOSED", function() closed("bank") end)
ns.On("GUILDBANKFRAME_OPENED", function() opened("guildbank", false) end)
ns.On("GUILDBANKFRAME_CLOSED", function() closed("guildbank") end)
