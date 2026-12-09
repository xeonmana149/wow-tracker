-- Restyle the native target and focus frames without replacing their secure
-- unit buttons, indicators, bars, auras, or Edit Mode positioning.
local _, ns = ...

-- Use the client's own status text so protected or secret combat values stay
-- with the native unit frames. Apply once; subsequent game settings are yours.
function ns.EnableUnitStatusTextOnce()
    ns.WhenSafe(function()
        if not ns.db or ns.db.unitStatusTextEnabled then return end
        local get = (C_CVar and C_CVar.GetCVar) or GetCVar
        local set = (C_CVar and C_CVar.SetCVar) or SetCVar
        if type(get) ~= "function" or type(set) ~= "function" then return end
        local ok, mode = pcall(get, "statusTextDisplay")
        if not ok or ns.Secret(mode) or type(mode) ~= "string" then return end
        local displayOK = pcall(set, "statusTextDisplay", "NUMERIC")
        local statusOK = pcall(set, "statusText", "1")
        if displayOK and statusOK then ns.db.unitStatusTextEnabled = true end
    end)
end
ns.On("PLAYER_LOGIN", ns.EnableUnitStatusTextOnce)
-- Flat fills (2026-12-02, style 1: "how can we make these plus target
-- frames look better"): no glossy texture, health in the unit's colour.
local UNIT_FILL = "Interface\\Buttons\\WHITE8X8"

-- Players in their class colour; creatures by how they feel about you
-- (red hostile, yellow neutral, green friendly), grey when tagged by
-- someone else. Anything the game keeps secret falls back to green.
local GREEN = { 0.31, 0.68, 0.29 }
local function healthColor(bar)
    local unit = type(bar) == "table" and (bar.fuiHealthUnit or bar.unit)
    if type(unit) ~= "string" or ns.Secret(unit) then return GREEN end
    local function ask(fn, ...)
        if type(fn) ~= "function" then return nil end
        local ok, a, b = pcall(fn, ...)
        if not ok or ns.Secret(a) or ns.Secret(b) then return nil end
        return a, b
    end
    -- A unit like "targettarget" can come back secret where "player" or
    -- "target" doesn't (2026-12-09: target of target stayed green on
    -- yourself). Ask about the same unit by a simpler name when there is one.
    if ask(UnitIsPlayer, unit) == nil and unit:find("target", 2, true) then
        for _, simpler in ipairs({ "player", "target", "focus" }) do
            if simpler ~= unit and ask(UnitIsUnit, unit, simpler) == true then
                unit = simpler
                break
            end
        end
    end
    if ask(UnitIsPlayer, unit) == true then
        local _, class = ask(UnitClass, unit)
        local c = type(class) == "string" and type(RAID_CLASS_COLORS) == "table" and RAID_CLASS_COLORS[class]
        if type(c) == "table" and type(c.r) == "number" and type(c.g) == "number" and type(c.b) == "number" then
            return { c.r * 0.9, c.g * 0.9, c.b * 0.9 }
        end
        return GREEN
    end
    if ask(UnitIsTapDenied, unit) == true then return { 0.5, 0.5, 0.5 } end
    local reaction = ask(UnitReaction, unit, "player")
    if type(reaction) == "number" then
        if reaction <= 3 then return { 0.78, 0.25, 0.2 } end
        if reaction == 4 then return { 0.85, 0.7, 0.2 } end
    end
    return GREEN
end

local function paintHealth(bar)
    local c = healthColor(bar)
    bar.fuiSettingHealthColor = true
    bar:SetStatusBarColor(c[1], c[2], c[3], 1)
    bar.fuiSettingHealthColor = nil
end

-- The native prediction segments use the same portrait-shaped masks as the
-- original fills. Our rectangular bars need those segments unmasked as well;
-- the client still controls each segment's position and predicted amount.
local function unmaskPredictions(bar)
    local mask = bar.fuiUnitMask
    if not mask then return end
    for _, name in ipairs({ "MyHealPredictionBar", "OtherHealPredictionBar", "TotalAbsorbBar", "HealAbsorbBar", "ManaCostPredictionBar" }) do
        local segment = bar[name]
        if type(segment) == "table" then
            for _, part in ipairs({ "Fill", "TiledFillOverlay" }) do
                local texture = segment[part]
                if type(texture) == "table" and type(texture.RemoveMaskTexture) == "function" then
                    pcall(texture.RemoveMaskTexture, texture, mask)
                end
                -- Native health atlases also have transparent padding even
                -- without the mask. Keep Blizzard's prediction tint while
                -- using the same full-height fill texture as the health bar.
                if part == "Fill" and name ~= "ManaCostPredictionBar" and type(texture) == "table"
                    and type(texture.SetTexture) == "function" then
                    local function applyFill(self)
                        self:SetTexture(UNIT_FILL)
                        if self.SetTexCoord then self:SetTexCoord(0, 1, 0, 1) end
                    end
                    if not texture.fuiPredictionAtlasHook and type(texture.SetAtlas) == "function" and hooksecurefunc then
                        texture.fuiPredictionAtlasHook = true
                        hooksecurefunc(texture, "SetAtlas", applyFill)
                    end
                    applyFill(texture)
                end
            end
        end
    end
end

local function bindShading(bar)
    local style = bar.fuiUnitBar
    if not style then return end
    local texture = type(bar.GetStatusBarTexture) == "function" and bar:GetStatusBarTexture()
    if type(texture) ~= "table" then texture = bar end
    -- Forever's portrait-shaped masks still clip the new rectangular fills.
    -- Detach only this bar's known mask from its fill and prediction segments.
    if bar.fuiUnitMask and type(texture.RemoveMaskTexture) == "function" then
        pcall(texture.RemoveMaskTexture, texture, bar.fuiUnitMask)
    end
    unmaskPredictions(bar)
    -- The client can update the fill atlas directly without calling the
    -- status bar's SetStatusBarTexture method.
    if texture ~= bar and not texture.fuiUnitAtlasHook and type(texture.SetAtlas) == "function" and hooksecurefunc then
        texture.fuiUnitAtlasHook = true
        hooksecurefunc(texture, "SetAtlas", function(self)
            if self.fuiSettingUnitAtlas then return end
            self.fuiSettingUnitAtlas = true
            self:SetTexture(UNIT_FILL)
            if self.SetTexCoord then self:SetTexCoord(0, 1, 0, 1) end
            if bar.fuiUnitMask and type(self.RemoveMaskTexture) == "function" then
                pcall(self.RemoveMaskTexture, self, bar.fuiUnitMask)
            end
            self.fuiSettingUnitAtlas = nil
        end)
    end
    style.shade:ClearAllPoints()
    style.shade:SetPoint("TOPLEFT", texture, "TOPLEFT", 0, 0)
    style.shade:SetPoint("BOTTOMRIGHT", texture, "BOTTOMRIGHT", 0, 0)
    style.sheen:ClearAllPoints()
    style.sheen:SetPoint("TOPLEFT", texture, "TOPLEFT", 0, 0)
    style.sheen:SetPoint("TOPRIGHT", texture, "TOPRIGHT", 0, 0)
end

local function flatFill(bar)
    if type(bar) == "table" and type(bar.SetStatusBarTexture) == "function" then
        bar:SetStatusBarTexture(UNIT_FILL)
        if bar.fuiHealth and type(bar.SetStatusBarColor) == "function" then
            paintHealth(bar)
        end
        bindShading(bar)
    end
end

local function powerFill(bar)
    if type(bar) ~= "table" or not bar.fuiUnitBar then return end
    flatFill(bar)
    local unit = bar.unit or bar.fuiPowerUnit
    if type(UnitPowerType) ~= "function" or type(unit) ~= "string" then return end
    local ok, powerType, token = pcall(UnitPowerType, unit)
    if not ok or ns.Secret(token) or ns.Secret(powerType) then return end
    if token == "MANA" or powerType == 0 then
        bar:SetStatusBarColor(0.16, 0.36, 0.78, 1)
        return
    end
    local info = type(PowerBarColor) == "table" and (PowerBarColor[token] or PowerBarColor[powerType])
    if type(info) == "table" and type(info.r) == "number" and type(info.g) == "number" and type(info.b) == "number" then
        bar:SetStatusBarColor(info.r, info.g, info.b, 1)
    end
end

local function styleBar(bar, isHealth)
    if type(bar) ~= "table" or bar.fuiUnitBar or type(bar.SetStatusBarTexture) ~= "function" then return end
    bar.fuiHealth = isHealth or nil
    flatFill(bar)
    -- The client can recolor health bars for class or reaction after our
    -- initial styling. Keep our colour after those updates as well.
    if isHealth and hooksecurefunc and type(bar.SetStatusBarColor) == "function" then
        hooksecurefunc(bar, "SetStatusBarColor", function(self)
            if self.fuiSettingHealthColor then return end
            paintHealth(self)
        end)
    end
    local bg = bar:CreateTexture(nil, "BACKGROUND", nil, -8)
    bg:SetAllPoints(bar)
    bg:SetColorTexture(ns.C.dark[1], ns.C.dark[2], ns.C.dark[3], ns.PanelAlpha())
    local sheen = bar:CreateTexture(nil, "OVERLAY", nil, 1)
    sheen:SetColorTexture(1, 0.91, 0.72, 0)
    sheen:SetHeight(2)
    local shade = bar:CreateTexture(nil, "OVERLAY", nil, 0)
    if type(CreateColor) == "function" and type(shade.SetGradient) == "function" then
        shade:SetColorTexture(1, 1, 1, 1)
        shade:SetGradient("VERTICAL", CreateColor(0, 0, 0, 0.18), CreateColor(0, 0, 0, 0))
    else
        shade:SetColorTexture(0, 0, 0, 0.12)
    end
    bar.fuiUnitBar = { background = bg, sheen = sheen, shade = shade }
    bindShading(bar)
    -- Player and target frames can reapply different native atlases on later
    -- updates. Restore the shared fill and keep the shading on its new edge.
    if hooksecurefunc then
        hooksecurefunc(bar, "SetStatusBarTexture", function(self, texture)
            if self.fuiSettingUnitTexture then return end
            if ns.Secret(texture) then return end
            if texture ~= UNIT_FILL then
                self.fuiSettingUnitTexture = true
                self:SetStatusBarTexture(UNIT_FILL)
                self.fuiSettingUnitTexture = nil
            end
            bindShading(self)
        end)
    end
    if not isHealth then powerFill(bar) end
end

-- A restrained hairline around the full bar, rather than around the fill,
-- stays visible as health or resources change.
local function borderBar(bar)
    local style = type(bar) == "table" and bar.fuiUnitBar
    if not style or style.edge then return end
    local lines = {}
    for i = 1, 4 do
        local line = bar:CreateTexture(nil, "OVERLAY", nil, 6)
        line:SetColorTexture(ns.C.gold[1], ns.C.gold[2], ns.C.gold[3], 0.65)
        if line.SetSnapToPixelGrid then line:SetSnapToPixelGrid(false) end
        if line.SetTexelSnappingBias then line:SetTexelSnappingBias(0) end
        lines[i] = line
    end
    lines[1]:SetPoint("TOPLEFT"); lines[1]:SetPoint("TOPRIGHT"); lines[1]:SetHeight(1)
    lines[2]:SetPoint("BOTTOMLEFT"); lines[2]:SetPoint("BOTTOMRIGHT"); lines[2]:SetHeight(1)
    -- Vertical strokes stop between the horizontals so the corners are not
    -- double-painted and darker than the other edges.
    lines[3]:SetPoint("TOPLEFT", 0, -1); lines[3]:SetPoint("BOTTOMLEFT", 0, 1); lines[3]:SetWidth(1)
    lines[4]:SetPoint("TOPRIGHT", 0, -1); lines[4]:SetPoint("BOTTOMRIGHT", 0, 1); lines[4]:SetWidth(1)
    style.edge = lines
end

-- Keep each bar inside the panel, separated from its neighbours; do not
-- resize the health bar or change its unit/value/colour handling.
-- nameRoom: how much wider than the health bar the name may be (a small
-- frame's bar is too short for most names).
local function alignBars(name, health, power, largerPower, nameRoom)
    if type(name) ~= "table" or type(health) ~= "table" or type(power) ~= "table" then return end
    local width = health:GetWidth()
    -- Frame geometry can be secret even outside combat, including while the
    -- client is updating player art. Leave the last safe layout in place.
    if ns.Secret(width) or type(width) ~= "number" or width <= 0 then return end
    name:ClearAllPoints()
    name:SetPoint("BOTTOM", health, "TOP", 0, 3)
    name:SetWidth(math.max(1, width + (nameRoom or -12)))
    if name.SetWordWrap then name:SetWordWrap(false) end
    if name.SetNonSpaceWrap then name:SetNonSpaceWrap(false) end
    if name.SetMaxLines then name:SetMaxLines(1) end
    name:SetJustifyH("CENTER")
    power:ClearAllPoints()
    power:SetPoint("TOPLEFT", health, "BOTTOMLEFT", 0, -2)
    power:SetPoint("TOPRIGHT", health, "BOTTOMRIGHT", 0, -2)
    power:SetWidth(width)
    if largerPower and power.SetHeight then power:SetHeight(12) end
end

local function styleManaCost(power)
    local prediction = type(power) == "table" and power.ManaCostPredictionBar
    local fill = type(prediction) == "table" and prediction.Fill
    if type(fill) ~= "table" or type(fill.SetColorTexture) ~= "function" then return end
    local function apply(self)
        self:SetColorTexture(0.98, 0.72, 0.20, 0.95)
        if self.SetVertexColor then self:SetVertexColor(1, 1, 1, 1) end
    end
    if not fill.fuiManaCostHook and type(fill.SetAtlas) == "function" and hooksecurefunc then
        fill.fuiManaCostHook = true
        hooksecurefunc(fill, "SetAtlas", apply)
    end
    apply(fill)
end

local function portraitRim(frame, portrait)
    local rim = frame:CreateTexture(nil, "OVERLAY", nil, 1)
    rim:SetTexture("Interface\\AddOns\\ForeverUI\\Art\\unit-portrait-ring.tga")
    rim:SetPoint("TOPLEFT", portrait, "TOPLEFT", -2, 2)
    rim:SetPoint("BOTTOMRIGHT", portrait, "BOTTOMRIGHT", 2, -2)
    rim:SetVertexColor(ns.C.gold[1], ns.C.gold[2], ns.C.gold[3], 0.9)
    return rim
end

-- The native atlas includes a portrait and name streak sized for Blizzard's
-- original frame. Use a single portrait-sized glow for our custom geometry.
local function alignThreatFlash(flash, portrait)
    if type(flash) ~= "table" or type(flash.ClearAllPoints) ~= "function" then return end
    if flash.SetTexture then flash:SetTexture("Interface\\AddOns\\ForeverUI\\Art\\unit-combat-glow.tga") end
    if flash.SetTexCoord then flash:SetTexCoord(0, 1, 0, 1) end
    if flash.SetVertexColor then flash:SetVertexColor(1, 0.1, 0.05, 1) end
    flash:ClearAllPoints()
    flash:SetPoint("TOPLEFT", portrait, "TOPLEFT", -4, 4)
    flash:SetPoint("BOTTOMRIGHT", portrait, "BOTTOMRIGHT", 4, -4)
    if not flash.fuiAtlasHook and type(flash.SetAtlas) == "function" and hooksecurefunc then
        flash.fuiAtlasHook = true
        hooksecurefunc(flash, "SetAtlas", function() pcall(alignThreatFlash, flash, portrait) end)
    end
end

local function updatePlayerStatusVisibility(status, replacement)
    if not status then return end
    -- Native rest/status animations can overwrite region alpha. A transparent
    -- texture cannot become a yellow rectangle when those animations play.
    if status.SetColorTexture then status:SetColorTexture(1, 1, 1, 0) end
    if status.SetAlpha then status:SetAlpha(0) end
    local combat = PlayerFrame and PlayerFrame.inCombat
    if replacement and replacement.SetShown then
        replacement:SetShown(not ns.Secret(combat) and combat == true)
    end
end

local function alignPlayerStatus(status, name)
    if type(status) ~= "table" or not status.SetTexture or not status.ClearAllPoints then return end
    if status.SetColorTexture then status:SetColorTexture(1, 1, 1, 0) end
    if status.SetTexCoord then status:SetTexCoord(0, 1, 0, 1) end
    status:ClearAllPoints()
    status:SetPoint("TOPLEFT", name, "TOPLEFT", -2, 1)
    status:SetPoint("BOTTOMRIGHT", name, "BOTTOMRIGHT", 2, -1)
    updatePlayerStatusVisibility(status, status.fuiCombatName)
    if not status.fuiAtlasHook and type(status.SetAtlas) == "function" and hooksecurefunc then
        status.fuiAtlasHook = true
        hooksecurefunc(status, "SetAtlas", function() pcall(alignPlayerStatus, status, name) end)
    end
end

-- Use the same on-screen gap on each side even when one frame is scaled.
-- The visible panel reaches in behind the portrait, so the bars and the
-- portrait read as one piece (style 1). `body` stays where the bars are
-- and is what the portrait anchors to; `panel` is drawn under both.
local function placePanel(panel, body, portrait, onLeft, gap)
    if type(panel) ~= "table" then return end
    local w = type(portrait.GetWidth) == "function" and portrait:GetWidth()
    if ns.Secret(w) or type(w) ~= "number" or w <= 0 then w = 0 end
    local reach = w / 2 + gap
    panel:ClearAllPoints()
    if onLeft then
        panel:SetPoint("TOPLEFT", body, "TOPLEFT", -reach, 0)
        panel:SetPoint("BOTTOMRIGHT", body, "BOTTOMRIGHT", 0, 0)
    else
        panel:SetPoint("TOPLEFT", body, "TOPLEFT", 0, 0)
        panel:SetPoint("BOTTOMRIGHT", body, "BOTTOMRIGHT", reach, 0)
    end
end

local function placePortrait(frame, body, portrait, onLeft, panel)
    local gap = 4
    if frame.GetEffectiveScale and UIParent.GetEffectiveScale then
        local ok, frameScale, uiScale = pcall(function() return frame:GetEffectiveScale(), UIParent:GetEffectiveScale() end)
        if ok and type(frameScale) == "number" and frameScale > 0 and type(uiScale) == "number" and uiScale > 0 then
            gap = gap * uiScale / frameScale
        end
    end
    portrait:ClearAllPoints()
    if onLeft then portrait:SetPoint("RIGHT", body, "LEFT", -gap, 0)
    else portrait:SetPoint("LEFT", body, "RIGHT", gap, 0) end
    placePanel(panel, body, portrait, onLeft, gap)
end

-- An invisible frame where the bars are, and the drawn panel one level
-- below everything else on the unit frame so the portrait sits on top.
local function makeBody(frame, name, power)
    local body = CreateFrame("Frame", nil, frame)
    body:SetFrameLevel(frame:GetFrameLevel())
    body:SetPoint("TOPLEFT", name, "TOPLEFT", -11, 4)
    body:SetPoint("BOTTOMRIGHT", power, "BOTTOMRIGHT", 5, -6)
    local panel = CreateFrame("Frame", nil, frame)
    panel:SetFrameLevel(math.max(0, frame:GetFrameLevel() - 1))
    ns.Panel(panel)
    return body, panel
end

local function installAuraSpacing(frame, name)
    if type(frame.AnchorAuraContainer) ~= "function" or not hooksecurefunc then return end
    local function position()
        local aura
        if type(frame.GetAuraContainer) == "function" then
            local ok, value = pcall(frame.GetAuraContainer, frame)
            if ok then aura = value end
        end
        if type(aura) ~= "table" or type(aura.SetPoint) ~= "function" then return end
        if type(aura.IsForbidden) == "function" then
            local ok, forbidden = pcall(aura.IsForbidden, aura)
            if not ok or ns.Secret(forbidden) or forbidden then return end
        end
        -- Keep the game's own mirrored layout when it is already above.
        if type(aura.IsFlowLayoutMirroredVertically) == "function" then
            local ok, mirrored = pcall(aura.IsFlowLayoutMirroredVertically, aura)
            if not ok or ns.Secret(mirrored) or mirrored then return end
        end
        if InCombatLockdown and InCombatLockdown() then
            if type(aura.IsProtected) ~= "function" then ns.WhenSafe(position); return end
            local ok, protected = pcall(aura.IsProtected, aura)
            if not ok or ns.Secret(protected) or protected then ns.WhenSafe(position); return end
        end
        aura:ClearAllPoints()
        aura:SetPoint("BOTTOMLEFT", name, "TOPLEFT", 0, 8)
    end
    hooksecurefunc(frame, "AnchorAuraContainer", position)
    position()
end

local function updateClassName(frame, unit)
    local skin = type(frame) == "table" and frame.fuiTargetSkin
    if not skin or not skin.className then return end
    local isPlayer = false
    if type(UnitIsPlayer) == "function" then
        local ok, value = pcall(UnitIsPlayer, unit)
        isPlayer = ok and not ns.Secret(value) and value == true
    end
    local color
    if isPlayer and type(UnitClass) == "function" then
        local ok, _, class = pcall(UnitClass, unit)
        if ok and not ns.Secret(class) and type(class) == "string" then
            color = type(RAID_CLASS_COLORS) == "table" and RAID_CLASS_COLORS[class]
        end
    end
    if type(color) == "table" and type(color.r) == "number" and type(color.g) == "number" and type(color.b) == "number" then
        skin.className:SetColorTexture(color.r, color.g, color.b, 0.45)
        skin.className:Show()
    else
        skin.className:Hide()
    end
    if skin.reaction and skin.reaction.SetAlpha then skin.reaction:SetAlpha(isPlayer and 0 or 0.35) end
end

-- Questie creates an anonymous target-frame child when an objective is
-- present. Move only a child carrying a Questie icon, never unrelated icons.
local function positionQuestieMarker(frame, portrait)
    if not (type(frame) == "table" and type(portrait) == "table" and type(frame.GetChildren) == "function") then return end
    if InCombatLockdown and InCombatLockdown() then return end
    for _, child in ipairs({ frame:GetChildren() }) do
        pcall(function()
            if type(child) ~= "table" or (child.IsForbidden and child:IsForbidden()) then return end
            local icon = child.Icon
            if type(icon) ~= "table" or type(icon.GetTexture) ~= "function" then return end
            local texture = icon:GetTexture()
            if type(texture) ~= "string" or not texture:lower():find("questie", 1, true) then return end
            child:ClearAllPoints()
            child:SetPoint("BOTTOM", portrait, "TOP", 0, 3)
        end)
    end
end

local questieHooks
local function installQuestieHooks()
    if questieHooks or type(QuestieLoader) ~= "table" or type(QuestieLoader.ImportModule) ~= "function" or not hooksecurefunc then return end
    local ok, module = pcall(QuestieLoader.ImportModule, QuestieLoader, "QuestieNameplate")
    if not ok or type(module) ~= "table" or type(module.DrawTargetFrame) ~= "function" then return end
    local function place()
        local frame = _G.TargetFrame
        local container = type(frame) == "table" and frame.TargetFrameContainer
        positionQuestieMarker(frame, type(container) == "table" and container.Portrait)
    end
    local function position()
        ns.WhenSafe(place)
    end
    hooksecurefunc(module, "DrawTargetFrame", position)
    if type(module.RedrawFrameIcon) == "function" then hooksecurefunc(module, "RedrawFrameIcon", position) end
    questieHooks = true
    position()
end

local m = ns.Module("targetframe", "Target and focus frames", function(m)
    for _, event in ipairs({ "PLAYER_ENTERING_WORLD", "PLAYER_TARGET_CHANGED", "PLAYER_FOCUS_CHANGED", "PLAYER_REGEN_ENABLED" }) do
        ns.On(event, function() m:Refresh() end)
    end
    ns.On("ADDON_LOADED", function() installQuestieHooks() end)
    installQuestieHooks()
    if type(UnitFrameManaBar_UpdateType) == "function" and hooksecurefunc then
        hooksecurefunc("UnitFrameManaBar_UpdateType", powerFill)
    end
    if type(UnitFrameHealthBar_Update) == "function" and hooksecurefunc then
        hooksecurefunc("UnitFrameHealthBar_Update", function(bar)
            if type(bar) == "table" and bar.fuiTargetHealth then flatFill(bar) end
        end)
    end
    m:Refresh()
end)

local function apply(frame)
    if type(frame) ~= "table" then return end
    if frame.fuiTargetSkin then
        local content = frame.TargetFrameContent
        local main = type(content) == "table" and content.TargetFrameContentMain
        local health = type(main) == "table" and main.HealthBarsContainer
        if type(main) == "table" and type(health) == "table" then alignBars(main.Name, health.HealthBar, main.ManaBar, true) end
        local container = frame.TargetFrameContainer
        if type(container) == "table" and type(container.Portrait) == "table" then
            placePortrait(frame, frame.fuiTargetSkin.body, container.Portrait, false, frame.fuiTargetSkin.panel)
        end
        return
    end
    local container, content = frame.TargetFrameContainer, frame.TargetFrameContent
    local main = type(content) == "table" and content.TargetFrameContentMain
    if type(container) ~= "table" or type(main) ~= "table" then return end
    local health, power, name, portrait = main.HealthBarsContainer, main.ManaBar, main.Name, container.Portrait
    if type(health) ~= "table" or type(power) ~= "table" or type(name) ~= "table" or type(portrait) ~= "table" then return end
    if type(health.HealthBar) == "table" then health.HealthBar.fuiUnitMask = health.HealthBarMask end
    power.fuiUnitMask = power.ManaBarMask
    power.fuiPowerUnit = frame == _G.FocusFrame and "focus" or "target"
    alignBars(name, health.HealthBar, power, true)
    if type(health.HealthBar) == "table" then
        health.HealthBar.fuiTargetHealth = true
        health.HealthBar.fuiHealthUnit = frame == _G.FocusFrame and "focus" or "target"
    end
    styleBar(health.HealthBar, true)
    styleBar(power)
    borderBar(health.HealthBar)
    borderBar(power)
    -- The client reapplies its health atlas when a target's classification changes.
    if type(frame.UpdateHealthBarVisuals) == "function" and hooksecurefunc then
        local function align() alignBars(name, health.HealthBar, power, true) end
        hooksecurefunc(frame, "UpdateHealthBarVisuals", function()
            flatFill(health.HealthBar)
            ns.WhenSafe(align)
        end)
    end

    local body, panel = makeBody(frame, name, power)
    placePortrait(frame, body, portrait, false, panel)
    local levelCircle = main.LevelBackgroundCircle
    if type(levelCircle) == "table" and type(levelCircle.ClearAllPoints) == "function" then
        levelCircle:ClearAllPoints()
        levelCircle:SetPoint("CENTER", portrait, "BOTTOMRIGHT", -4, 4)
    end
    local portraitPanel = portraitRim(frame, portrait)
    alignThreatFlash(container.Flash, portrait)
    if type(container.FrameTexture) == "table" and container.FrameTexture.SetAlpha then
        container.FrameTexture:SetAlpha(0)
    end
    if type(main.ReputationColor) == "table" and main.ReputationColor.SetAlpha then
        -- Keep the native reaction colour as a subtle friendly/hostile cue.
        main.ReputationColor:SetAlpha(0.35)
    end
    local className = main:CreateTexture(nil, "BACKGROUND", nil, 1)
    className:SetPoint("TOPLEFT", name, "TOPLEFT", -2, 1)
    className:SetPoint("BOTTOMRIGHT", name, "BOTTOMRIGHT", 2, -1)
    className:Hide()
    frame.fuiTargetSkin = { body = body, panel = panel, portrait = portraitPanel, className = className, reaction = main.ReputationColor }
    installAuraSpacing(frame, name)
end

local function placeTargetOfTarget(frame, owner)
    if not (type(frame) == "table" and type(owner) == "table" and type(owner.fuiTargetSkin) == "table") then return end
    -- Protected unit frames cannot anchor to our addon-created backdrop.
    -- Preserve the backdrop's position when geometry is available, but anchor
    -- to the native owner instead so the client accepts the relationship.
    local x, y = 0, -20
    local body = owner.fuiTargetSkin.body
    if type(body) == "table" and type(body.GetRight) == "function" and type(body.GetBottom) == "function"
        and type(owner.GetRight) == "function" and type(owner.GetBottom) == "function" then
        local ok, br, bb, bs, oright, obottom, oscale = pcall(function()
            return body:GetRight(), body:GetBottom(), body:GetEffectiveScale(), owner:GetRight(), owner:GetBottom(), owner:GetEffectiveScale()
        end)
        if ok and not ns.Secret(br) and not ns.Secret(bb) and not ns.Secret(bs) and not ns.Secret(oright)
            and not ns.Secret(obottom) and not ns.Secret(oscale) and type(br) == "number" and type(bb) == "number"
            and type(bs) == "number" and type(oright) == "number" and type(obottom) == "number"
            and type(oscale) == "number" and oscale > 0 and bs > 0 then
            x, y = br * bs / oscale - oright, bb * bs / oscale - obottom - 20
        end
    end
    frame:ClearAllPoints()
    frame:SetPoint("TOPRIGHT", owner, "BOTTOMRIGHT", x, y)
end

local function applyTargetOfTarget(frame, owner)
    if type(frame) ~= "table" or frame.fuiTargetOfTargetSkin then return end
    local name, portrait, health, power = frame.Name, frame.Portrait, frame.HealthBar, frame.ManaBar
    if type(name) ~= "table" or type(portrait) ~= "table" or type(health) ~= "table"
        or type(power) ~= "table" then return end
    health.fuiUnitMask = health.HealthBarMask
    power.fuiUnitMask = power.ManaBarMask
    power.fuiPowerUnit = owner == _G.FocusFrame and "focustarget" or "targettarget"
    health.fuiHealthUnit = power.fuiPowerUnit
    -- Built like the player and target frames (2026-12-09, "the target of
    -- target is not the same either"): health refilled and recoloured after
    -- the client's own updates, gold hairline on both bars, the panel
    -- reaching in behind the portrait, and room for the whole name.
    health.fuiTargetHealth = true
    alignBars(name, health, power, false, 8)
    styleBar(health, true)
    styleBar(power)
    borderBar(health)
    borderBar(power)
    local body, panel = makeBody(frame, name, power)
    placePortrait(frame, body, portrait, true, panel)
    local rim = portraitRim(frame, portrait)
    if type(frame.FrameTexture) == "table" and type(frame.FrameTexture.SetAlpha) == "function" then
        frame.FrameTexture:SetAlpha(0)
    end
    frame.fuiTargetOfTargetSkin = { body = body, panel = panel, portrait = rim }
    placeTargetOfTarget(frame, owner)
    if type(owner) == "table" and type(owner.SetSmallSize) == "function" and hooksecurefunc and not owner.fuiTotPositionHook then
        owner.fuiTotPositionHook = true
        hooksecurefunc(owner, "SetSmallSize", function()
            ns.WhenSafe(function() placeTargetOfTarget(frame, owner) end)
        end)
    end
end

function m:Refresh()
    if InCombatLockdown and InCombatLockdown() then
        updateClassName(_G.TargetFrame, "target")
        updateClassName(_G.FocusFrame, "focus")
        return
    end
    apply(_G.TargetFrame)
    apply(_G.FocusFrame)
    installQuestieHooks()
    updateClassName(_G.TargetFrame, "target")
    updateClassName(_G.FocusFrame, "focus")
    local target, focus = _G.TargetFrame, _G.FocusFrame
    applyTargetOfTarget(type(target) == "table" and target.totFrame or _G.TargetFrameToT, target)
    applyTargetOfTarget(type(focus) == "table" and focus.totFrame or _G.FocusFrameToT, focus)
end

local player = ns.Module("playerframe", "Player frame", function(self)
    for _, event in ipairs({ "PLAYER_ENTERING_WORLD", "PLAYER_REGEN_ENABLED" }) do
        ns.On(event, function() self:Refresh() end)
    end
    self:Refresh()
end)

function player:Refresh()
    if InCombatLockdown and InCombatLockdown() then return end
    local frame = _G.PlayerFrame
    if type(frame) ~= "table" then return end
    if frame.fuiPlayerSkin then
        local existing = frame.PlayerFrameContainer
        if type(existing) == "table" and type(existing.PlayerPortrait) == "table" then
            placePortrait(frame, frame.fuiPlayerSkin.body, existing.PlayerPortrait, true, frame.fuiPlayerSkin.panel)
        end
        return
    end
    local container, content = frame.PlayerFrameContainer, frame.PlayerFrameContent
    local main = type(content) == "table" and content.PlayerFrameContentMain
    local area = type(main) == "table" and main.ManaBarArea
    local power = type(area) == "table" and area.ManaBar
    local name = _G.PlayerName
    local portrait = type(container) == "table" and container.PlayerPortrait
    if type(main) ~= "table" or type(main.HealthBarsContainer) ~= "table"
        or type(power) ~= "table" or type(name) ~= "table" or type(portrait) ~= "table" then return end
    power.fuiPowerUnit = "player"
    if type(main.HealthBarsContainer.HealthBar) == "table" then main.HealthBarsContainer.HealthBar.fuiHealthUnit = "player" end
    if type(main.HealthBarsContainer.HealthBar) == "table" then
        main.HealthBarsContainer.HealthBar.fuiUnitMask = main.HealthBarsContainer.HealthBarMask
    end
    power.fuiUnitMask = power.ManaBarMask
    alignBars(name, main.HealthBarsContainer.HealthBar, power, true)
    if type(PlayerFrame_UpdatePlayerNameTextAnchor) == "function" and hooksecurefunc then
        local function align() alignBars(name, main.HealthBarsContainer.HealthBar, power, true) end
        hooksecurefunc("PlayerFrame_UpdatePlayerNameTextAnchor", function() ns.WhenSafe(align) end)
    end
    styleBar(main.HealthBarsContainer.HealthBar, true)
    styleBar(power)
    borderBar(main.HealthBarsContainer.HealthBar)
    borderBar(power)
    styleManaCost(power)

    local body, panel = makeBody(frame, name, power)
    placePortrait(frame, body, portrait, true, panel)
    local portraitMask = container.PlayerPortraitMask
    if type(portraitMask) == "table" and type(portraitMask.ClearAllPoints) == "function" then
        portraitMask:ClearAllPoints()
        portraitMask:SetPoint("TOPLEFT", portrait, "TOPLEFT", 0, 0)
        portraitMask:SetPoint("BOTTOMRIGHT", portrait, "BOTTOMRIGHT", 0, 0)
    end
    local levelCircle = main.LevelBackgroundCircle
    if type(levelCircle) == "table" and type(levelCircle.ClearAllPoints) == "function" then
        levelCircle:ClearAllPoints()
        levelCircle:SetPoint("CENTER", portrait, "BOTTOMLEFT", 4, 4)
    end
    local portraitPanel = portraitRim(frame, portrait)
    alignThreatFlash(container.FrameFlash, portrait)
    if type(main.StatusTexture) == "table" and main.CreateTexture then
        local combatName = main:CreateTexture(nil, "ARTWORK")
        combatName:SetPoint("TOPLEFT", name, "TOPLEFT", -2, 1)
        combatName:SetPoint("BOTTOMRIGHT", name, "BOTTOMRIGHT", 2, -1)
        combatName:SetColorTexture(0.8, 0.12, 0.08, 0.25)
        main.StatusTexture.fuiCombatName = combatName
    end
    alignPlayerStatus(main.StatusTexture, name)
    if type(PlayerFrame_UpdateStatus) == "function" and hooksecurefunc and type(main.StatusTexture) == "table" then
        hooksecurefunc("PlayerFrame_UpdateStatus", function()
            updatePlayerStatusVisibility(main.StatusTexture, main.StatusTexture.fuiCombatName)
        end)
    end
    if type(PlayerFrame_UpdateFlashTextureVisuals) == "function" and hooksecurefunc then
        local function alignFlash() alignThreatFlash(container.FrameFlash, portrait) end
        hooksecurefunc("PlayerFrame_UpdateFlashTextureVisuals", function() ns.WhenSafe(alignFlash) end)
    end
    if type(container.FrameTexture) == "table" and container.FrameTexture.SetAlpha then
        container.FrameTexture:SetAlpha(0)
    end
    frame.fuiPlayerSkin = { body = body, panel = panel, portrait = portraitPanel }
end

local pet = ns.Module("petframe", "Pet frame", function(self)
    for _, event in ipairs({ "PLAYER_ENTERING_WORLD", "UNIT_PET", "PLAYER_REGEN_ENABLED" }) do
        ns.On(event, function() self:Refresh() end)
    end
    self:Refresh()
end)

function pet:Refresh()
    if InCombatLockdown and InCombatLockdown() then return end
    local frame, name, health, power = _G.PetFrame, _G.PetName, _G.PetFrameHealthBar, _G.PetFrameManaBar
    local portrait = type(frame) == "table" and (frame.Portrait or _G.PetPortrait)
    if type(frame) ~= "table" or frame.fuiPetSkin or type(name) ~= "table"
        or type(health) ~= "table" or type(power) ~= "table" or type(portrait) ~= "table" then return end
    health.fuiHealthUnit = "pet"
    alignBars(name, health, power)
    styleBar(health, true)
    styleBar(power)
    local body = CreateFrame("Frame", nil, frame)
    body:SetFrameLevel(frame:GetFrameLevel())
    body:SetPoint("TOPLEFT", name, "TOPLEFT", -11, 3)
    body:SetPoint("BOTTOMRIGHT", power, "BOTTOMRIGHT", 5, -6)
    ns.Panel(body)
    local rim = portraitRim(frame, portrait)
    if type(_G.PetFrameTexture) == "table" and PetFrameTexture.SetAlpha then PetFrameTexture:SetAlpha(0) end
    frame.fuiPetSkin = { body = body, portrait = rim }
end

local party = ns.Module("partyframe", "Party frames", function(self)
    for _, event in ipairs({ "PLAYER_ENTERING_WORLD", "GROUP_ROSTER_UPDATE", "PLAYER_REGEN_ENABLED" }) do
        ns.On(event, function() self:Refresh() end)
    end
    local group = _G.PartyFrame
    if type(group) == "table" and type(group.InitializePartyMemberFrames) == "function" and hooksecurefunc then
        hooksecurefunc(group, "InitializePartyMemberFrames", function() self:Refresh() end)
    end
    self:Refresh()
end)

local function applyPartyMember(frame)
    if type(frame) ~= "table" then return end
    if frame.fuiPartySkin then
        local container = frame.HealthBarContainer
        alignBars(frame.Name, type(container) == "table" and container.HealthBar, frame.ManaBar)
        return
    end
    local healthContainer = frame.HealthBarContainer
    local health = type(healthContainer) == "table" and healthContainer.HealthBar
    local power, name, portrait = frame.ManaBar, frame.Name, frame.Portrait
    if type(health) ~= "table" or type(power) ~= "table" or type(name) ~= "table"
        or type(portrait) ~= "table" then return end
    alignBars(name, health, power)
    styleBar(health, true)
    styleBar(power)
    local body = CreateFrame("Frame", nil, frame)
    body:SetFrameLevel(frame:GetFrameLevel())
    body:SetPoint("TOPLEFT", name, "TOPLEFT", -11, 3)
    body:SetPoint("BOTTOMRIGHT", power, "BOTTOMRIGHT", 5, -6)
    ns.Panel(body)
    local rim = portraitRim(frame, portrait)
    if type(frame.Texture) == "table" and type(frame.Texture.SetAlpha) == "function" then frame.Texture:SetAlpha(0) end
    -- The game reassigns these fills on group and vehicle art updates.
    if type(frame.UpdateArt) == "function" and hooksecurefunc then
        hooksecurefunc(frame, "UpdateArt", function()
            flatFill(health)
            powerFill(power)
            if not (InCombatLockdown and InCombatLockdown()) then alignBars(name, health, power) end
        end)
    end
    frame.fuiPartySkin = { body = body, portrait = rim, role = ns.PartyRoleBadge(frame, portrait) }
    ns.UpdatePartyRoles()
end

-- 2026-12-04 ("re add dps, tank, healer icons on top of these for
-- dungeons/raids"): the portraits-only party frames fade the game's own role
-- icon with the bars, so each portrait gets its own badge on the ring's top
-- left. Only inside a dungeon or raid, and only once the member has a role.
local ROLE_ICONS = "Interface\\LFGFrame\\UI-LFG-ICON-PORTRAITROLES"
local ROLE_COORDS = {
    TANK = { 0, 19 / 64, 22 / 64, 41 / 64 },
    HEALER = { 20 / 64, 39 / 64, 1 / 64, 20 / 64 },
    DAMAGER = { 20 / 64, 39 / 64, 22 / 64, 41 / 64 },
}
local roleBadges = {}

function ns.PartyRoleBadge(frame, portrait)
    local badge = frame:CreateTexture(nil, "OVERLAY", nil, 3)
    badge:SetTexture(ROLE_ICONS)
    badge:SetSize(18, 18)
    badge:SetPoint("CENTER", portrait, "TOPLEFT", 3, -3)
    badge:Hide()
    roleBadges[#roleBadges + 1] = { frame = frame, badge = badge }
    return badge
end

local function memberUnit(frame, index)
    local unit = frame.unit
    if type(unit) ~= "string" and type(frame.GetAttribute) == "function" then unit = frame:GetAttribute("unit") end
    return type(unit) == "string" and unit or ("party" .. index)
end

function ns.UpdatePartyRoles()
    local inside, kind = false, nil
    if type(IsInInstance) == "function" then inside, kind = IsInInstance() end
    local show = inside and (kind == "party" or kind == "raid")
    local getRole = type(UnitGroupRolesAssigned) == "function" and UnitGroupRolesAssigned or nil
    for i, entry in ipairs(roleBadges) do
        local role
        if show and getRole then
            local ok, r = pcall(getRole, memberUnit(entry.frame, entry.frame.layoutIndex or i))
            if ok and not ns.Secret(r) then role = r end
        end
        local coords = role and ROLE_COORDS[role]
        if coords then
            entry.badge:SetTexCoord(coords[1], coords[2], coords[3], coords[4])
            entry.badge:Show()
        else
            entry.badge:Hide()
        end
    end
end

for _, event in ipairs({ "PLAYER_ENTERING_WORLD", "GROUP_ROSTER_UPDATE", "PLAYER_ROLES_ASSIGNED", "ZONE_CHANGED_NEW_AREA" }) do
    ns.On(event, function() ns.UpdatePartyRoles() end)
end

function party:Refresh()
    if InCombatLockdown and InCombatLockdown() then return end
    local group = _G.PartyFrame
    if type(group) ~= "table" then return end
    for i = 1, 4 do
        local member
        if type(group.GetPartyMemberFrame) == "function" then member = group:GetPartyMemberFrame(i) end
        member = member or group["MemberFrame" .. i] or _G["PartyMemberFrame" .. i]
        applyPartyMember(member)
    end
end

-- The game's party frames on the left, hidden while HealBot is loaded
-- (2026-12-02: "i keep healbot up all the time, just hide them"). HealBot
-- already shows the group, so these were a second copy. Faded out and made
-- unclickable rather than taken away, so switching it off brings them back
-- without a reload. Out of combat only: they're secure frames.
local hiddenParty = {}

local function healBotLoaded()
    local loaded = C_AddOns and C_AddOns.IsAddOnLoaded or IsAddOnLoaded
    return type(loaded) == "function" and loaded("HealBot") and true or false
end

function ns.PartyHidden()
    return ns.Opt("partyHideWithHealBot") and healBotLoaded()
end

local function partyMembers(group, name)
    local list = {}
    for i = 1, name == "PartyFrame" and 4 or 5 do
        local member = type(group.GetPartyMemberFrame) == "function" and group:GetPartyMemberFrame(i)
            or group["MemberFrame" .. i] or _G[name .. "Member" .. i]
        if name == "PartyFrame" and not member then member = _G["PartyMemberFrame" .. i] end
        if type(member) == "table" then list[#list + 1] = member end
    end
    return list
end

-- 2026-12-03 ("I still want to be able to see the portrait/race of people
-- in my group to be able to target"): the game's party frames keep each
-- member's portrait, still clickable to target them; their bars, name and
-- backdrop are faded out, and only the portrait takes clicks.
local function fadeAllBut(frame, keep, path, saved)
    local function fade(object)
        if type(object) ~= "table" or type(object.SetAlpha) ~= "function" or saved.alpha[object] ~= nil then return end
        saved.alpha[object] = type(object.GetAlpha) == "function" and object:GetAlpha() or 1
        object:SetAlpha(0)
    end
    if type(frame.GetChildren) == "function" then
        for _, child in ipairs({ frame:GetChildren() }) do
            if path[child] then fadeAllBut(child, keep, path, saved)
            elseif not keep[child] then fade(child) end
        end
    end
    if type(frame.GetRegions) == "function" then
        for _, region in ipairs({ frame:GetRegions() }) do
            if not keep[region] and not path[region] then fade(region) end
        end
    end
end

local function number(fn, object)
    if type(object) ~= "table" or type(object[fn]) ~= "function" then return nil end
    local ok, v = pcall(object[fn], object)
    return ok and type(v) == "number" and v or nil
end

local function portraitOnly(member, saved)
    local portrait = member.Portrait
    if type(portrait) ~= "table" then return false end
    local keep, path = { [portrait] = true }, {}
    local skin = member.fuiPartySkin
    if skin and skin.portrait then keep[skin.portrait] = true end
    if skin and skin.role then keep[skin.role] = true end
    -- Frames between the member and its portrait stay, but their other
    -- pieces fade.
    local parent = type(portrait.GetParent) == "function" and portrait:GetParent()
    while type(parent) == "table" and parent ~= member do
        path[parent] = true
        parent = type(parent.GetParent) == "function" and parent:GetParent()
    end
    fadeAllBut(member, keep, path, saved)
    -- Clicks only land on the portrait, not the invisible bars beside it.
    local mL, mR, mT, mB = number("GetLeft", member), number("GetRight", member), number("GetTop", member), number("GetBottom", member)
    local pL, pR, pT, pB = number("GetLeft", portrait), number("GetRight", portrait), number("GetTop", portrait), number("GetBottom", portrait)
    if mL and mR and mT and mB and pL and pR and pT and pB and type(member.SetHitRectInsets) == "function" then
        if saved.insets[member] == nil then
            saved.insets[member] = type(member.GetHitRectInsets) == "function" and { member:GetHitRectInsets() } or { 0, 0, 0, 0 }
        end
        member:SetHitRectInsets(math.max(0, pL - mL), math.max(0, mR - pR), math.max(0, mT - pT), math.max(0, pB - mB))
    end
    return true
end

local function restoreParty(saved)
    for object, alpha in pairs(saved.alpha) do object:SetAlpha(alpha) end
    for member, insets in pairs(saved.insets) do
        if type(member.SetHitRectInsets) == "function" then member:SetHitRectInsets(insets[1] or 0, insets[2] or 0, insets[3] or 0, insets[4] or 0) end
    end
    for member, on in pairs(saved.mouse) do
        if type(member.EnableMouse) == "function" and not (member.IsForbidden and member:IsForbidden()) then
            member:EnableMouse(on)
        end
    end
end

function ns.UpdatePartyHide()
    if InCombatLockdown and InCombatLockdown() then return end
    local hide = ns.PartyHidden()
    for _, name in ipairs({ "PartyFrame", "CompactPartyFrame" }) do
        local group = _G[name]
        if type(group) == "table" and not (group.IsForbidden and group:IsForbidden()) then
            local saved = hiddenParty[group]
            if hide and name == "PartyFrame" then
                -- Restore first, so new members and moved frames are redone.
                if saved then restoreParty(saved) end
                saved = { alpha = {}, insets = {}, mouse = {} }
                hiddenParty[group] = saved
                for _, member in ipairs(partyMembers(group, name)) do
                    if not (member.IsForbidden and member:IsForbidden()) and not portraitOnly(member, saved)
                        and type(member.EnableMouse) == "function" then
                        -- No portrait to keep: hide it as before.
                        saved.alpha[member] = saved.alpha[member] or (member.GetAlpha and member:GetAlpha() or 1)
                        member:SetAlpha(0)
                        local on = type(member.IsMouseEnabled) == "function" and member:IsMouseEnabled()
                        saved.mouse[member] = on ~= false
                        member:EnableMouse(false)
                    end
                end
            elseif hide then
                if not saved then
                    saved = { alpha = group.GetAlpha and group:GetAlpha() or 1, mouse = {} }
                    hiddenParty[group] = saved
                end
                if group.SetAlpha then group:SetAlpha(0) end
                for _, member in ipairs(partyMembers(group, name)) do
                    if type(member.EnableMouse) == "function" and not (member.IsForbidden and member:IsForbidden()) then
                        if saved.mouse[member] == nil then
                            local on = type(member.IsMouseEnabled) == "function" and member:IsMouseEnabled()
                            saved.mouse[member] = on ~= false
                        end
                        member:EnableMouse(false)
                    end
                end
            elseif saved then
                if saved.insets then
                    restoreParty(saved)
                else
                    if group.SetAlpha then group:SetAlpha(saved.alpha) end
                    for member, on in pairs(saved.mouse) do
                        if type(member.EnableMouse) == "function" and not (member.IsForbidden and member:IsForbidden()) then
                            member:EnableMouse(on)
                        end
                    end
                end
                hiddenParty[group] = nil
            end
        end
    end
end

for _, event in ipairs({ "PLAYER_LOGIN", "PLAYER_ENTERING_WORLD", "GROUP_ROSTER_UPDATE", "PLAYER_REGEN_ENABLED" }) do
    ns.On(event, function() ns.UpdatePartyHide() end)
end

----------------------------------------------------------------------
-- A small copy of your own debuffs and buffs on the player frame
-- (2026-12-09, "I want my buffs in the top right normally but smaller
-- cloned version so I want debuffs on top of my name plate and they build
-- upwards and then my buffs under my nameplate and they build downwards").
-- Display only: the game's BuffFrame and DebuffFrame stay where they are and
-- are still where you right-click to cancel.
----------------------------------------------------------------------

local MIRROR_SIZE, MIRROR_GAP, MIRROR_PER_ROW = 18, 2, 8
local MIRROR_MAX = { HARMFUL = 16, HELPFUL = 32 }

local function mirrorCell(holder, list, i)
    local cell = list[i]
    if cell then return cell end
    cell = CreateFrame("Frame", nil, holder)
    cell:SetSize(MIRROR_SIZE, MIRROR_SIZE)
    ns.Panel(cell, { noBg = true })
    cell.icon = cell:CreateTexture(nil, "ARTWORK")
    cell.icon:SetPoint("TOPLEFT", 1, -1)
    cell.icon:SetPoint("BOTTOMRIGHT", -1, 1)
    cell.icon:SetTexCoord(0.08, 0.92, 0.08, 0.92)
    cell.type = cell:CreateTexture(nil, "OVERLAY", nil, 7)
    cell.type:SetPoint("BOTTOMLEFT", 1, 1)
    cell.type:SetPoint("BOTTOMRIGHT", -1, 1)
    cell.type:SetHeight(2)
    cell.type:Hide()
    cell.count = ns.Text(cell, 8, ns.C.text, "OVERLAY")
    cell.count:SetPoint("BOTTOMRIGHT", cell, "BOTTOMRIGHT", 1, 0)
    cell.time = ns.Text(cell, 8, ns.C.muted, "OVERLAY")
    cell:EnableMouse(true)
    cell:SetScript("OnEnter", function(self)
        if not GameTooltip then return end
        GameTooltip:SetOwner(self, "ANCHOR_BOTTOMRIGHT")
        local ok = type(GameTooltip.SetUnitAura) == "function"
            and pcall(GameTooltip.SetUnitAura, GameTooltip, "player", self.index, self.filter)
        if ok then GameTooltip:Show() else GameTooltip:Hide() end
    end)
    cell:SetScript("OnLeave", function() if GameTooltip then GameTooltip:Hide() end end)
    cell:Hide()
    list[i] = cell
    return cell
end

-- Debuffs: rows above the frame, building upward. Buffs: rows below,
-- building downward. Each timer sits under its icon.
local function placeMirrorCell(cell, anchor, i, filter)
    local col, row = (i - 1) % MIRROR_PER_ROW, math.floor((i - 1) / MIRROR_PER_ROW)
    local step = MIRROR_SIZE + MIRROR_GAP + 9
    cell:ClearAllPoints()
    cell.time:ClearAllPoints()
    if filter == "HARMFUL" then
        cell:SetPoint("BOTTOMLEFT", anchor, "TOPLEFT", col * (MIRROR_SIZE + MIRROR_GAP), 13 + row * step)
        cell.time:SetPoint("TOP", cell, "BOTTOM", 0, -1)
    else
        cell:SetPoint("TOPLEFT", anchor, "BOTTOMLEFT", col * (MIRROR_SIZE + MIRROR_GAP), -4 - row * step)
        cell.time:SetPoint("TOP", cell, "BOTTOM", 0, -1)
    end
end

local function mirrorTime(cell)
    local expiry = cell.expiry
    if type(expiry) ~= "number" or expiry <= 0 or type(GetTime) ~= "function" then cell.time:SetText(""); return end
    local left = expiry - GetTime()
    if left <= 0 then
        cell.time:SetText("")
        -- ran out while the game wasn't telling us (in combat): gone, and
        -- the rest close up (repackMirror)
        cell:Hide()
        return true
    elseif left >= 3600 then cell.time:SetText(math.ceil(left / 3600) .. "h")
    elseif left >= 60 then cell.time:SetText(math.ceil(left / 60) .. "m")
    else cell.time:SetText(tostring(math.ceil(left))) end
end

local mirror
-- Lay the shown icons out again in order, so a hidden one leaves no gap
-- (2026-12-09, "why is there a gap between buffs?")
local function repackMirror()
    local player = _G.PlayerFrame
    local skin = type(player) == "table" and player.fuiPlayerSkin
    local anchor = type(skin) == "table" and skin.panel or player
    if not mirror or type(anchor) ~= "table" then return end
    for filter, list in pairs(mirror.cells) do
        local n = 0
        for _, cell in ipairs(list) do
            if cell:IsShown() then
                n = n + 1
                placeMirrorCell(cell, anchor, n, filter)
            end
        end
    end
end
local function fillMirror()
    if not mirror then return end
    local player = _G.PlayerFrame
    local skin = type(player) == "table" and player.fuiPlayerSkin
    local anchor = type(skin) == "table" and skin.panel or player
    if type(anchor) ~= "table" then return end
    -- In combat this client stops handing addons your auras (2026-12-09,
    -- "why are the buffs under my nameplate hidden when in combat?"). Keep
    -- what was last seen instead of emptying the rows: each icon goes when
    -- its timer runs out, and the rows refresh when combat ends.
    local inCombat = InCombatLockdown and InCombatLockdown()
    for filter, list in pairs(mirror.cells) do
        local shown = 0
        local readable = C_UnitAuras and type(C_UnitAuras.GetAuraDataByIndex) == "function"
        if readable and inCombat then
            local ok, first = pcall(C_UnitAuras.GetAuraDataByIndex, "player", 1, filter)
            readable = ok and type(first) == "table" and not ns.Secret(first)
        end
        if inCombat and not readable then
            shown = #list -- leave this row as it is
        elseif readable then
            for i = 1, 40 do
                if shown >= MIRROR_MAX[filter] then break end
                local ok, aura = pcall(C_UnitAuras.GetAuraDataByIndex, "player", i, filter)
                if not ok or type(aura) ~= "table" or ns.Secret(aura) then break end
                shown = shown + 1
                local cell = mirrorCell(mirror, list, shown)
                placeMirrorCell(cell, anchor, shown, filter)
                if not pcall(cell.icon.SetTexture, cell.icon, aura.icon) then
                    cell.icon:SetTexture("Interface\Icons\INV_Misc_QuestionMark")
                end
                local stacks = aura.applications
                cell.count:SetText((not ns.Secret(stacks) and type(stacks) == "number" and stacks > 1) and tostring(stacks) or "")
                local expiry = aura.expirationTime
                cell.expiry = (not ns.Secret(expiry) and type(expiry) == "number") and expiry or nil
                mirrorTime(cell)
                cell.index, cell.filter = i, filter
                -- a debuff's type (magic, curse, ...) as a thin coloured line
                local kind = aura.dispelName
                local colour = filter == "HARMFUL" and not ns.Secret(kind) and type(kind) == "string"
                    and type(DebuffTypeColor) == "table" and DebuffTypeColor[kind]
                if type(colour) == "table" and type(colour.r) == "number" then
                    cell.type:SetColorTexture(colour.r, colour.g, colour.b, 1)
                    cell.type:Show()
                else
                    cell.type:Hide()
                end
                cell:Show()
            end
        end
        for i = shown + 1, #list do list[i]:Hide() end
    end
end

local auraCopy = ns.Module("playerauracopy", "Small buffs and debuffs on the player frame", function(self)
    mirror = CreateFrame("Frame", "ForeverUIPlayerAuraCopy", UIParent)
    mirror:SetSize(1, 1)
    mirror:SetPoint("CENTER")
    mirror.cells = { HARMFUL = {}, HELPFUL = {} }
    ns.On("UNIT_AURA", function(_, unit) if unit == "player" then fillMirror() end end)
    for _, event in ipairs({ "PLAYER_ENTERING_WORLD", "PLAYER_REGEN_ENABLED" }) do
        ns.On(event, fillMirror)
    end
    local elapsed = 0
    mirror:SetScript("OnUpdate", function(_, dt)
        elapsed = elapsed + dt
        if elapsed < 0.25 then return end
        elapsed = 0
        local gone = false
        for _, list in pairs(mirror.cells) do
            for _, cell in ipairs(list) do
                if cell:IsShown() and mirrorTime(cell) then gone = true end
            end
        end
        if gone then repackMirror() end
    end)
    fillMirror()
end)

function auraCopy:Refresh()
    fillMirror()
end
