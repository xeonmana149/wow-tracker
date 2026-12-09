-- Forever UI - the game's objective tracker ("All Objectives", "Quests" on
-- the right of the screen), 2026-12-09: "can we hide this quest thing by
-- default like just have the all objectives be minimised when login or after
-- reload and if you could theme it to be like my wow ui addon too".
--
-- Two switches in Options:
--   trackercollapse - minimise the whole tracker once at login and after a
--     /reload, with the tracker's own collapse. Expand it by hand any time.
--   trackerstyle    - its headers and minimise buttons in the dark-and-gold
--     look. Textures and hooks only; the game's frames, buttons and quest
--     item buttons stay its own.

local _, ns = ...

local function tracker()
    local f = _G.ObjectiveTrackerFrame
    return type(f) == "table" and f or nil
end

----------------------------------------------------------------------
-- Minimised at login
----------------------------------------------------------------------

local function isCollapsed(f)
    if type(f.IsCollapsed) == "function" then
        local ok, value = pcall(f.IsCollapsed, f)
        if ok and not ns.Secret(value) then return value == true end
    end
    if not ns.Secret(f.isCollapsed) and f.isCollapsed ~= nil then return f.isCollapsed == true end
    return nil
end

local function collapseTracker()
    local f = tracker()
    if not f or isCollapsed(f) == true then return end
    -- The tracker's own collapse, the same as pressing its minimise button
    if type(f.SetCollapsed) == "function" then
        local ok, err = pcall(f.SetCollapsed, f, true)
        if not ok then ns.Err("objective tracker", err) end
        return
    end
    local header = type(f.Header) == "table" and f.Header
    local button = header and header.MinimizeButton
    if type(button) == "table" and type(button.Click) == "function" then
        pcall(button.Click, button)
    end
end

ns.Module("trackercollapse", "Objectives start minimised", function()
    ns.On("PLAYER_ENTERING_WORLD", function(_, isLogin, isReload)
        -- only at login and /reload, not every loading screen
        if isLogin or isReload then ns.WhenSafe(collapseTracker) end
    end)
end)

----------------------------------------------------------------------
-- The look
----------------------------------------------------------------------

-- Every header the tracker has: its own ("All Objectives") and one per
-- section ("Quests", "Campaign", "Achievements", ...).
local SECTIONS = {
    "CampaignQuestObjectiveTracker", "QuestObjectiveTracker", "AdventureObjectiveTracker",
    "AchievementObjectiveTracker", "MonthlyActivitiesObjectiveTracker", "InitiativeTasksObjectiveTracker",
    "ProfessionsRecipeTracker", "BonusObjectiveTracker", "WorldQuestObjectiveTracker",
    "ScenarioObjectiveTracker", "UIWidgetObjectiveTracker",
}

local function headers()
    local list, seen = {}, {}
    local function add(owner)
        local header = type(owner) == "table" and owner.Header
        if type(header) == "table" and not seen[header] then
            seen[header] = true
            list[#list + 1] = header
        end
    end
    local f = tracker()
    add(f)
    if f and type(f.modules) == "table" then
        for _, module in ipairs(f.modules) do add(module) end
    end
    for _, name in ipairs(SECTIONS) do add(_G[name]) end
    return list
end

-- The tracker's own header as a compact strip: about the height of Forever
-- UI's other headers, with a smaller expand button
local MAIN_WIDTH, MAIN_HEIGHT, MAIN_BUTTON = 96, 18, 14

local function tint(texture)
    if type(texture) ~= "table" or type(texture.SetVertexColor) ~= "function" then return end
    local function apply(self)
        if self.SetDesaturated then self:SetDesaturated(true) end
        self:SetVertexColor(ns.C.bright[1], ns.C.bright[2], ns.C.bright[3], 1)
    end
    -- collapsing swaps the arrow's atlas; keep it gold
    if not texture.fuiTrackerTint and type(texture.SetAtlas) == "function" and hooksecurefunc then
        texture.fuiTrackerTint = true
        hooksecurefunc(texture, "SetAtlas", apply)
    end
    apply(texture)
end

local function styleButton(button)
    if type(button) ~= "table" or button.fuiTrackerStyled then return end
    button.fuiTrackerStyled = true
    local edge = CreateFrame("Frame", nil, button)
    edge:SetAllPoints(button)
    edge:SetFrameLevel(math.max(0, button:GetFrameLevel() - 1))
    ns.Panel(edge, { alpha = 0.9 })
    for _, getter in ipairs({ "GetNormalTexture", "GetPushedTexture" }) do
        if type(button[getter]) == "function" then
            local ok, texture = pcall(button[getter], button)
            if ok then tint(texture) end
        end
    end
    if type(button.GetHighlightTexture) == "function" then
        local ok, highlight = pcall(button.GetHighlightTexture, button)
        if ok and type(highlight) == "table" and highlight.SetColorTexture then
            highlight:SetColorTexture(ns.C.bright[1], ns.C.bright[2], ns.C.bright[3], 0.15)
        end
    end
end

local function styleHeader(header)
    if header.fuiTrackerStyled then return end
    header.fuiTrackerStyled = true
    -- the game's banner art goes; a dark panel with the gold hairline instead
    local background = header.Background
    if type(background) == "table" and type(background.SetAlpha) == "function" then
        background:SetAlpha(0)
    end
    local main = tracker()
    main = main and main.Header == header
    local panel = CreateFrame("Frame", nil, header)
    panel:SetFrameLevel(math.max(0, header:GetFrameLevel() - 1))
    if main then
        -- The tracker's own header ("All Objectives"), 2026-12-09: "this is
        -- too large and should just says quests". A short "Quests" tab on
        -- the header's right, centred in its height so it never reaches up
        -- into what sits above ("tab is way too long overlaps with tab
        -- above"), with our own label over the game's text (hidden, never
        -- changed: the game still uses it). Shown only while the tracker is
        -- minimised: expanded, the Quests section's own header says it
        -- ("redunent has two quests bars").
        panel:SetPoint("RIGHT", header, "RIGHT", 4, 0)
        panel:SetSize(MAIN_WIDTH, MAIN_HEIGHT)
        local text = header.Text
        if type(text) == "table" and type(text.SetAlpha) == "function" then text:SetAlpha(0) end
        local label = ns.Text(panel, 11, ns.C.bright, "OVERLAY")
        label:SetPoint("LEFT", panel, "LEFT", 8, 0)
        label:SetText("Quests")
        header.fuiTrackerLabel = label
        local button = header.MinimizeButton
        if type(button) == "table" and type(button.SetSize) == "function" then
            button:SetSize(MAIN_BUTTON, MAIN_BUTTON)
            if type(button.ClearAllPoints) == "function" then
                button:ClearAllPoints()
                button:SetPoint("RIGHT", panel, "RIGHT", -3, 0)
            end
        end
    else
        panel:SetPoint("TOPLEFT", header, "TOPLEFT", -4, 0)
        panel:SetPoint("BOTTOMRIGHT", header, "BOTTOMRIGHT", 4, 0)
        local text = header.Text
        if type(text) == "table" and type(text.SetTextColor) == "function" then
            text:SetTextColor(ns.C.bright[1], ns.C.bright[2], ns.C.bright[3])
            if type(text.SetShadowColor) == "function" then text:SetShadowColor(0, 0, 0, 1) end
        end
    end
    ns.Panel(panel, { alpha = 0.85 })
    header.fuiTrackerPanel = panel
    styleButton(header.MinimizeButton)
end

-- The "Quests" tab only while the whole tracker is minimised (the small
-- button stays either way, to minimise it again)
local function showMainTab()
    local f = tracker()
    local header = f and f.Header
    local panel = type(header) == "table" and header.fuiTrackerLabel and header.fuiTrackerPanel
    if not panel then return end
    panel:SetShown(isCollapsed(f) ~= false)
end

local hooked
local function styleAll()
    -- sections appear as you pick up their first objective: look again
    -- whenever the tracker lays itself out
    local f = tracker()
    if not hooked and f and type(f.Update) == "function" and hooksecurefunc then
        hooked = true
        hooksecurefunc(f, "Update", styleAll)
        for _, method in ipairs({ "SetCollapsed", "ToggleCollapsed" }) do
            if type(f[method]) == "function" then hooksecurefunc(f, method, showMainTab) end
        end
    end
    for _, header in ipairs(headers()) do
        local ok, err = pcall(styleHeader, header)
        if not ok then ns.Err("objective tracker look", err) end
    end
    showMainTab()
end

ns.Module("trackerstyle", "Objective tracker look", function()
    styleAll()
    ns.On("PLAYER_ENTERING_WORLD", styleAll)
end)
