-- Crafter's Journal (another author's addon) beside Forever Gold's auction
-- house (2026-12-02: "can we make crafter's journal work with our auction
-- house?").
--
-- Crafter's Journal puts its buttons and panels on the game's own auction
-- window, and searches and buys through it. Forever Gold hides that window
-- (shrunk to nothing) and shows its own, so all of that went with it. When
-- ours is the one in use, this moves Crafter's Journal's pieces onto ours,
-- and sends its "search for this" and "buy this material" to ours.
-- Crafter's Journal itself isn't changed: only what it exposes as the
-- global CraftersJournal, and its named frames.
local _, ns = ...

local C = {}
ns.Crafters = C

local FRAMES = {
    "CraftersJournalAHButton", -- the button above the auction house
    "CraftersJournalShoppingMini", -- the small shopping list beside it
    "CraftersJournalAuctionSellPanel", -- its "sell these" panel beside it
    "CraftersJournalMainFrame", -- its main window, when opened beside it
}

local function CJ()
    local t = rawget(_G, "CraftersJournal")
    return type(t) == "table" and t or nil
end

local function A()
    return ns.AuctionUI
end

local function ours()
    local a = A()
    return a and a.UsingOurs and a.UsingOurs() and a.IsShown and a.IsShown()
end

local function pieces()
    local list = {}
    for _, name in ipairs(FRAMES) do
        local f = rawget(_G, name)
        if type(f) == "table" and f.GetParent then
            list[#list + 1] = f
        end
    end
    local cj = CJ()
    if cj and type(cj.ahListButton) == "table" and cj.ahListButton.GetParent then
        list[#list + 1] = cj.ahListButton
    end
    return list
end

local function points(f)
    local list = {}
    local n = f.GetNumPoints and f:GetNumPoints() or 10
    for i = 1, n do
        local p = { f:GetPoint(i) }
        if p[1] == nil then
            break
        end
        p.n = select("#", f:GetPoint(i))
        list[#list + 1] = p
    end
    return list
end

-- Everything of Crafter's Journal held by (or placed against) `from` goes
-- to `to` instead.
local function move(from, to)
    if not (from and to) then
        return 0
    end
    local moved = 0
    for _, f in ipairs(pieces()) do
        if f:GetParent() == from then
            f:SetParent(to)
            moved = moved + 1
        end
        local list, changed = points(f), false
        for _, p in ipairs(list) do
            if p[2] == from then
                p[2], changed = to, true
            end
        end
        if changed then
            f:ClearAllPoints()
            for _, p in ipairs(list) do
                f:SetPoint(unpack(p, 1, p.n))
            end
            moved = moved + 1
        end
    end
    return moved
end

function C.Sync()
    if not CJ() then
        return 0
    end
    local win = rawget(_G, "ForeverGoldAuctionFrame")
    local game = rawget(_G, "AuctionHouseFrame")
    if ours() then
        return move(game, win)
    end
    return move(win, game)
end

-- While the auction house is open: Crafter's Journal places some of its
-- panels again as it goes (its sell panel from code nothing outside can
-- hook), so check now and then too. Only what still points at the game's
-- window changes, so nothing flickers.
local ticker
local function watch(on)
    if ticker then
        ticker:Cancel()
        ticker = nil
    end
    if on and C_Timer and C_Timer.NewTicker then
        ticker = C_Timer.NewTicker(0.5, function()
            if not ns.ahOpen then
                watch(false)
                return
            end
            C.Sync()
        end)
    end
end

local function itemName(id)
    local cj = CJ()
    local name
    if cj and type(cj.GetItemData) == "function" then
        local ok, n = pcall(cj.GetItemData, cj, id)
        if ok then
            name = n
        end
    end
    if type(name) ~= "string" and C_Item and C_Item.GetItemInfo then
        name = ns.try(C_Item.GetItemInfo, id)
    end
    return type(name) == "string" and name ~= "" and name or nil
end

local hooked = false
function C.Hook()
    local cj = CJ()
    if hooked or not cj then
        return
    end
    hooked = true
    -- Its search and buy go to our window when it's the one showing.
    local search, buy = cj.SearchAuction, cj.OpenAuctionBuy
    if type(search) == "function" then
        cj.SearchAuction = function(self, itemID, ...)
            local name = ours() and type(itemID) == "number" and itemName(itemID)
            if name and ns.SearchAH then
                ns.SearchAH(name)
                return
            end
            return search(self, itemID, ...)
        end
    end
    if type(buy) == "function" then
        cj.OpenAuctionBuy = function(self, itemID, qty, ...)
            if ours() and A().OpenToBuy(itemID, qty) then
                return
            end
            return buy(self, itemID, qty, ...)
        end
    end
    -- After it places its pieces, move them onto ours.
    if type(hooksecurefunc) == "function" then
        for _, name in ipairs({ "OnAuctionHouseShow", "PlaceScanButtons", "PlaceShoppingMini", "SetupShoppingMini",
            "ToggleShoppingMini", "OpenShoppingAtAuction", "ShowMainFrame" }) do
            if type(cj[name]) == "function" then
                hooksecurefunc(cj, name, function() C.Sync() end)
            end
        end
    end
end

ns.Listen("READY", function()
    C.Hook()
end)

ns.Listen("AH_SHOW", function()
    C.Hook()
    if not CJ() then
        return
    end
    -- Crafter's Journal sets up on the same event, sometimes a moment later.
    C_Timer.After(0, function() C.Sync() end)
    C_Timer.After(0.3, function() C.Sync() end)
    watch(true)
end)

ns.Listen("AH_CLOSED", function()
    watch(false)
end)

-- Switching between Forever's window and the game's moves them along.
local a = ns.AuctionUI
if a and type(hooksecurefunc) == "function" then
    for _, name in ipairs({ "Open", "UseBlizzard", "UseOurs" }) do
        if type(a[name]) == "function" then
            hooksecurefunc(a, name, function() C.Sync() end)
        end
    end
end
