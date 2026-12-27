-- Forever UI, start to finish in the mock client.
local M = MOCK
local ns = NS
local failed = 0
local function check(ok, what)
    M.realPrint((ok and "  ok   " or "  FAIL ") .. what)
    if not ok then failed = failed + 1 end
end
OneForAllDB = { qol = { copyChat = true, chatHide = true } }
do
local minimapRings = {}
for _, method in ipairs({ "SetQuestBlobRingAlpha", "SetQuestBlobRingScalar", "SetArchBlobRingAlpha", "SetArchBlobRingScalar" }) do
    Minimap[method] = function(_, value) minimapRings[method] = value end
end
M.fire("ADDON_LOADED", "ForeverUI")
M.fire("PLAYER_LOGIN")
M.fire("PLAYER_ENTERING_WORLD")
check(minimapRings.SetQuestBlobRingAlpha == 0 and minimapRings.SetQuestBlobRingScalar == 0
    and minimapRings.SetArchBlobRingAlpha == 0 and minimapRings.SetArchBlobRingScalar == 0,
    "the square minimap removes the round quest and archaeology ring artifacts")
MinimapCluster:UpdateMinimapConfig()
check(Minimap._mask == "Interface\\Buttons\\WHITE8X8" and minimapRings.SetQuestBlobRingAlpha == 0,
    "the square mask and ring fix survive a native minimap configuration update")
end
check(OneForAllDB.qol.chatHide == false, "OneForAll's chat hide button is disabled before its login setup")
do
    local previous, initialized = C_CVar, ns.db.unitStatusTextEnabled
    local values = {statusTextDisplay = "NONE", statusText = "0"}
    C_CVar = {GetCVar = function(key) return values[key] end, SetCVar = function(key, value) values[key] = value end}
    ns.db.unitStatusTextEnabled = nil
    ns.EnableUnitStatusTextOnce()
    check(values.statusTextDisplay == "NUMERIC" and values.statusText == "1",
        "player and target status text is enabled with native numeric values")
    values.statusTextDisplay = "PERCENT"
    ns.EnableUnitStatusTextOnce()
    check(values.statusTextDisplay == "PERCENT", "later changes to the game's status text setting are respected")
    C_CVar, ns.db.unitStatusTextEnabled = previous, initialized
end

for _, m in ipairs(ns.modules) do
    check(m.built, m.name .. " is built")
end
check(not ns.modules.blessings and not ns.modules.dispel and not ns.modules.healing and not ns.modules.nameplates
    and not ns.InstanceGuide, "the removed blessings, dispels, healing frames, nameplates and instance guide are gone")
check(#ns.errors == 0, "no errors: " .. tostring(ns.errors[1]))
local nameplateSizeSetting = M.settings.settings.FOREVERUI_CVAR_NAMEPLATEGLOBALSCALE
local stackingSetting = M.settings.settings.FOREVERUI_CVAR_NAMEPLATEMOTION
check(nameplateSizeSetting and stackingSetting, "available native nameplate scale and stacking controls are registered")
M.combat = true
nameplateSizeSetting:SetValue(1.2)
nameplateSizeSetting:SetValue(1.3)
check(M.cvars.nameplateGlobalScale == "1", "native nameplate setting changes wait during combat")
M.combat = false
M.fire("PLAYER_REGEN_ENABLED")
check(M.cvars.nameplateGlobalScale == "1.3", "the latest queued nameplate size applies after combat")
nameplateSizeSetting:SetValue(1)
CharacterFrame:ShowSubFrame("PVPRankFrame")
check(CharacterFrame.RightPaneHost.fuiPvpDivider:IsShown(), "PvP details have a gold divider")
CharacterFrame:ShowSubFrame("ReputationFrame")
check(not CharacterFrame.RightPaneHost.fuiPvpDivider:IsShown(), "the PvP divider is hidden on other character tabs")
local guildButton = ns.modules.micro.buttons[7]
guildButton._scripts.OnClick(guildButton, "LeftButton")
check(M.guildToggleCount == 1 and not guildButton.fuiLocked,
    "guild button calls the game's guild toggle once")
-- Exercise lock-state updates with the manually sized layout below; the
-- automatic layout is tested separately with explicit screen coordinates.
ns.db.opts.microFit = false
local dungeon = ns.modules.micro.buttons[8]
LFDMicroButton._enabled = false
LFDMicroButton.disabledTooltip = "Available at level 15"
ns.modules.micro.strip._scripts.OnUpdate(ns.modules.micro.strip, 0.2)
check(dungeon.fuiLocked and dungeon.fuiLockText:IsShown() and dungeon.fuiIcon:GetAlpha() == 0.35,
    "a locked native menu button is dimmed and marked with a lock")
check(dungeon.fuiLockText:IsShown() and dungeon.fuiLockText:GetText() == "Available at level 15",
    "the locked cell shows the native requirement in red text")
dungeon._scripts.OnEnter(dungeon)
check(table.concat(GameTooltip._lines or {}, " "):find("Locked or unavailable", 1, true), "hover explains the locked state")
LFDMicroButton._enabled = true
ns.modules.micro.strip._scripts.OnUpdate(ns.modules.micro.strip, 0.2)
check(not dungeon.fuiLocked and not dungeon.fuiLockText:IsShown() and dungeon.fuiIcon:GetAlpha() == 1,
    "the menu updates when the native button unlocks")
check(not dungeon.fuiLockText:IsShown(), "unlocking removes the lock text")
GameMenuFrame:Show()
CharacterMicroButton._enabled = false
ns.modules.micro.strip._scripts.OnUpdate(ns.modules.micro.strip, 0.2)
check(not ns.modules.micro.buttons[1].fuiLocked, "opening the game menu doesn't falsely lock character")
GameMenuFrame:Hide()
ns.modules.micro.strip._scripts.OnUpdate(ns.modules.micro.strip, 0.2)
check(ns.modules.micro.buttons[1].fuiLocked, "the native state refreshes after the game menu closes")
CharacterMicroButton._enabled = true
ns.modules.micro.strip._scripts.OnUpdate(ns.modules.micro.strip, 0.2)

-- XP bar
do
    local unitFill = "Interface\\Buttons\\WHITE8X8"
    local function unitBar(parent)
        local bar = CreateFrame("StatusBar", nil, parent)
        bar:SetWidth(120)
        bar._fillTexture = bar:CreateTexture()
        bar._fillTexture.SetAtlas = function(self, atlas) self._atlas = atlas end
        bar.GetStatusBarTexture = function(self) return self._fillTexture end
        bar.SetStatusBarTexture = function(self, texture) self._fill = texture end
        bar.SetStatusBarColor = function(self, r, g, b) self._fillColor = { r, g, b } end
        return bar
    end
    local function nativeUnit(name)
        local frame = CreateFrame("Button", name, UIParent)
        frame.TargetFrameContainer = CreateFrame("Frame", nil, frame)
        frame.TargetFrameContainer.Portrait = frame:CreateTexture()
        frame.TargetFrameContainer.FrameTexture = frame:CreateTexture()
        frame.TargetFrameContainer.Flash = frame:CreateTexture()
        frame.TargetFrameContainer.Flash.SetAtlas = function(self, atlas) self._atlas = atlas end
        frame.TargetFrameContent = CreateFrame("Frame", nil, frame)
        local main = CreateFrame("Frame", nil, frame.TargetFrameContent)
        frame.TargetFrameContent.TargetFrameContentMain = main
        main.Name = frame:CreateFontString()
        main.ReputationColor = frame:CreateTexture()
        main.LevelBackgroundCircle = frame:CreateTexture()
        main.HealthBarsContainer = CreateFrame("Frame", nil, main)
        main.HealthBarsContainer.HealthBar = unitBar(main.HealthBarsContainer)
        main.ManaBar = unitBar(main)
        main.HealthBarsContainer.HealthBarMask = {}
        main.ManaBar.ManaBarMask = {}
        main.HealthBarsContainer.HealthBar._fillTexture.RemoveMaskTexture = function(self, mask) self.removedMask = mask end
        main.ManaBar._fillTexture.RemoveMaskTexture = function(self, mask) self.removedMask = mask end
        frame.auraContainer = CreateFrame("Frame", nil, frame)
        frame.GetAuraContainer = function(self) return self.auraContainer end
        frame.AnchorAuraContainer = function(self)
            self.auraContainer:ClearAllPoints()
            self.auraContainer:SetPoint("TOPLEFT", self, "BOTTOMLEFT", 0, 0)
        end
        frame.UpdateHealthBarVisuals = function(self) self.TargetFrameContent.TargetFrameContentMain.HealthBarsContainer.HealthBar._fill = "native" end
        return frame
    end
    TargetFrame, FocusFrame = nativeUnit("TargetFrame"), nativeUnit("FocusFrame")
    local previousQuestieLoader = QuestieLoader
    local questModule = { DrawTargetFrame = function() end, RedrawFrameIcon = function() end }
    QuestieLoader = { ImportModule = function(_, name) if name == "QuestieNameplate" then return questModule end end }
    local questMarker = CreateFrame("Frame", nil, TargetFrame)
    questMarker.Icon = questMarker:CreateTexture()
    questMarker.Icon.GetTexture = function() return "Interface\\AddOns\\Questie\\Icons\\loot.blp" end
    TargetFrame.GetChildren = function() return questMarker end
    ns.modules.targetframe:Refresh()
    check(TargetFrame.fuiTargetSkin and FocusFrame.fuiTargetSkin
        and TargetFrame.TargetFrameContainer.FrameTexture:GetAlpha() == 0
        and TargetFrame.TargetFrameContent.TargetFrameContentMain.ReputationColor:GetAlpha() == 0.35,
        "target and focus use gold panels while retaining native unit frames")
    local flashPoint, flashRelative, flashAnchor, flashX, flashY = FocusFrame.TargetFrameContainer.Flash:GetPoint()
    check(flashPoint == "TOPLEFT" and flashRelative == FocusFrame.TargetFrameContainer.Portrait
        and flashAnchor == "TOPLEFT" and flashX == -4 and flashY == 4,
        "focus threat glow follows its own portrait rather than the target")
    FocusFrame.TargetFrameContainer.Flash:SetAtlas("native-threat-art")
    check(FocusFrame.TargetFrameContainer.Flash._texture:find("unit%-combat%-glow"),
        "native threat updates retain the portrait-sized glow")
    local portraitPoint, portraitRelative, portraitAnchor, portraitX = TargetFrame.TargetFrameContainer.Portrait:GetPoint()
    local levelPoint, levelRelative = TargetFrame.TargetFrameContent.TargetFrameContentMain.LevelBackgroundCircle:GetPoint()
    check(portraitPoint == "LEFT" and portraitRelative == TargetFrame.fuiTargetSkin.body and portraitAnchor == "RIGHT"
        and portraitX == 4 and levelPoint == "CENTER" and levelRelative == TargetFrame.TargetFrameContainer.Portrait,
        "target portrait clears the panel and the level badge follows it")
    questModule:DrawTargetFrame()
    local markerPoint, markerRelative, markerAnchor, _, markerY = questMarker:GetPoint()
    check(markerPoint == "BOTTOM" and markerRelative == TargetFrame.TargetFrameContainer.Portrait
        and markerAnchor == "TOP" and markerY == 3, "Questie's target icon is centered above the portrait")
    QuestieLoader = previousQuestieLoader
    local oldIsPlayer, oldClass, oldColors = UnitIsPlayer, UnitClass, RAID_CLASS_COLORS
    UnitIsPlayer = function(unit) return unit == "target" end
    UnitClass = function() return "Shaman", "SHAMAN" end
    RAID_CLASS_COLORS = { SHAMAN = { r = 0, g = 0.44, b = 0.87 } }
    ns.modules.targetframe:Refresh()
    check(TargetFrame.fuiTargetSkin.className:IsShown()
        and TargetFrame.fuiTargetSkin.className._color[3] == 0.87
        and TargetFrame.fuiTargetSkin.reaction:GetAlpha() == 0
        and not FocusFrame.fuiTargetSkin.className:IsShown(),
        "player target names show their class color without replacing NPC reaction colors")
    UnitIsPlayer, UnitClass, RAID_CLASS_COLORS = oldIsPlayer, oldClass, oldColors
    ns.modules.targetframe:Refresh()
    local skin = TargetFrame.fuiTargetSkin
    ns.modules.targetframe:Refresh()
    check(TargetFrame.fuiTargetSkin == skin, "unit frame refresh does not duplicate the panels")
    local targetHealth = TargetFrame.TargetFrameContent.TargetFrameContentMain.HealthBarsContainer.HealthBar
    local targetMain = TargetFrame.TargetFrameContent.TargetFrameContentMain
    check(targetHealth._fillTexture.removedMask == targetMain.HealthBarsContainer.HealthBarMask
        and targetMain.ManaBar._fillTexture.removedMask == targetMain.ManaBar.ManaBarMask,
        "the game's shaped health and mana masks no longer clip the rectangular fills")
    TargetFrame:AnchorAuraContainer()
    local auraPoint, auraRelative, auraAnchor, _, auraY = TargetFrame.auraContainer:GetPoint(1)
    check(auraPoint == "BOTTOMLEFT" and auraRelative == targetMain.Name and auraAnchor == "TOPLEFT" and auraY == 8,
        "target buffs and debuffs stay above the panel when the game reanchors them")
    TargetFrame.auraContainer.IsFlowLayoutMirroredVertically = function() return true end
    TargetFrame:AnchorAuraContainer()
    local _, mirroredRelative = TargetFrame.auraContainer:GetPoint(1)
    check(mirroredRelative == TargetFrame, "the native mirrored aura layout is preserved")
    TargetFrame.auraContainer.IsFlowLayoutMirroredVertically = function() return false end
    TargetFrame.auraContainer.IsProtected = function() return true end
    M.combat = true
    TargetFrame:AnchorAuraContainer()
    local _, combatRelative = TargetFrame.auraContainer:GetPoint(1)
    check(combatRelative == TargetFrame, "protected target auras are not repositioned during combat")
    M.combat = false
    M.fire("PLAYER_REGEN_ENABLED")
    local _, afterCombatRelative = TargetFrame.auraContainer:GetPoint(1)
    check(afterCombatRelative == targetMain.Name, "protected target auras are repositioned after combat")
    targetMain.ManaBar.unit = "target"
    UnitFrameManaBar_UpdateType(targetMain.ManaBar)
    check(targetMain.ManaBar._fill == unitFill and targetMain.ManaBar._fillColor[1] == 1
        and targetMain.ManaBar._fillColor[2] == 0.85 and targetMain.ManaBar._fillColor[3] == 0.1,
        "power type updates retain the shaded texture and the energy color")
    local oldPowerType = UnitPowerType
    UnitPowerType = function() return 0, "MANA" end
    UnitFrameManaBar_UpdateType(targetMain.ManaBar)
    check(targetMain.ManaBar._fillColor[1] == 0.16 and targetMain.ManaBar._fillColor[2] == 0.36
        and targetMain.ManaBar._fillColor[3] == 0.78, "mana uses a readable blue without changing other resource colors")
    UnitPowerType = oldPowerType
    local namePoint, nameRel = targetMain.Name:GetPoint(1)
    local powerPoint, powerRel, _, _, powerY = targetMain.ManaBar:GetPoint(1)
    check(namePoint == "BOTTOM" and nameRel == targetHealth and powerPoint == "TOPLEFT" and powerRel == targetHealth
        and powerY == -2 and targetMain.Name:GetWidth() == targetHealth:GetWidth() - 12
        and targetMain.ManaBar:GetWidth() == targetHealth:GetWidth(), "unit names and bars are centered with room between borders")
    check(targetHealth._fill == unitFill and targetHealth.fuiUnitBar
        and FocusFrame.TargetFrameContent.TargetFrameContentMain.ManaBar._fill == unitFill,
        "target and focus health and power bars use the shared shaded fill")
    local targetShade = targetHealth.fuiUnitBar.shade
    check(targetShade:GetPoint(1) ~= nil, "target health shading is anchored to the fill")
    targetHealth:SetStatusBarTexture("native-atlas")
    targetMain.ManaBar:SetStatusBarTexture("native-atlas")
    check(targetHealth._fill == unitFill and targetMain.ManaBar._fill == unitFill
        and targetMain.ManaBar.fuiUnitBar.shade ~= nil,
        "native texture refreshes keep the matching health and power shading")
    check(targetHealth._fillColor[2] > targetHealth._fillColor[1] and #targetHealth.fuiUnitBar.edge == 4
        and #targetMain.ManaBar.fuiUnitBar.edge == 4,
        "target health and power have subtle full-bar borders and health stays green")
    TargetFrame:UpdateHealthBarVisuals()
    check(targetHealth._fill == unitFill, "target health stays shaded after native classification updates")
    targetHealth:GetStatusBarTexture():SetAtlas("native-target-health")
    check(targetHealth:GetStatusBarTexture()._texture == unitFill, "direct native atlas changes restore the shared fill")
    UnitFrameHealthBar_Update(targetHealth)
    check(targetHealth._fillColor[2] > targetHealth._fillColor[1], "native health updates do not make target health white")
    targetHealth:SetStatusBarColor(0.1, 0.2, 1)
    check(targetHealth._fillColor[2] > targetHealth._fillColor[3], "native class coloring cannot turn target health blue")
    local function secondaryTarget(parent)
        local f = CreateFrame("Button", nil, parent)
        f.Name, f.Portrait, f.FrameTexture = f:CreateFontString(), f:CreateTexture(), f:CreateTexture()
        f.HealthBar, f.ManaBar = unitBar(f), unitBar(f)
        return f
    end
    TargetFrame.totFrame, FocusFrame.totFrame = secondaryTarget(TargetFrame), secondaryTarget(FocusFrame)
    M.combat = true
    ns.modules.targetframe:Refresh()
    check(not TargetFrame.totFrame.fuiTargetOfTargetSkin, "target-of-target styling waits for combat to end")
    M.combat = false
    M.fire("PLAYER_REGEN_ENABLED")
    check(TargetFrame.totFrame.fuiTargetOfTargetSkin and FocusFrame.totFrame.fuiTargetOfTargetSkin
        and TargetFrame.totFrame.FrameTexture:GetAlpha() == 0
        and TargetFrame.totFrame.HealthBar._fill == unitFill and FocusFrame.totFrame.ManaBar._fill == unitFill,
        "target-of-target and focus target use matching portrait, panels and bars")
    local totPoint, totRelative, totAnchor, _, totY = FocusFrame.totFrame:GetPoint()
    check(totPoint == "TOPRIGHT" and totRelative == FocusFrame and totAnchor == "BOTTOMRIGHT" and totY == -20,
        "focus target anchors to the native focus frame with clearance")
    local totSkin = TargetFrame.totFrame.fuiTargetOfTargetSkin
    ns.modules.targetframe:Refresh()
    check(TargetFrame.totFrame.fuiTargetOfTargetSkin == totSkin, "target-of-target styling is not duplicated")
    PlayerFrame = CreateFrame("Button", "PlayerFrame", UIParent)
    PlayerFrame.PlayerFrameContainer = CreateFrame("Frame", nil, PlayerFrame)
    PlayerFrame.PlayerFrameContainer.PlayerPortrait = PlayerFrame:CreateTexture()
    PlayerFrame.PlayerFrameContainer.PlayerPortraitMask = PlayerFrame:CreateTexture()
    PlayerFrame.PlayerFrameContainer.FrameTexture = PlayerFrame:CreateTexture()
    PlayerFrame.PlayerFrameContainer.FrameFlash = PlayerFrame:CreateTexture()
    PlayerFrame.PlayerFrameContent = CreateFrame("Frame", nil, PlayerFrame)
    local main = CreateFrame("Frame", nil, PlayerFrame.PlayerFrameContent)
    main.StatusTexture = PlayerFrame:CreateTexture()
    local oldResting, oldUpdateStatus = IsResting, PlayerFrame_UpdateStatus
    local oldNameAnchor = PlayerFrame_UpdatePlayerNameTextAnchor
    PlayerFrame_UpdatePlayerNameTextAnchor = function() end
    local resting = false
    IsResting = function() return resting end
    PlayerFrame_UpdateStatus = function() end
    PlayerFrame.PlayerFrameContent.PlayerFrameContentMain = main
    PlayerName = PlayerFrame:CreateFontString()
    main.HealthBarsContainer = CreateFrame("Frame", nil, main)
    main.HealthBarsContainer.HealthBar = unitBar(main.HealthBarsContainer)
    main.HealthBarsContainer.HealthBarMask = {}
    main.HealthBarsContainer.HealthBar._fillTexture.RemoveMaskTexture = function(self, mask) self.removedMask = mask end
    for _, name in ipairs({"MyHealPredictionBar", "OtherHealPredictionBar", "TotalAbsorbBar", "HealAbsorbBar"}) do
        local segment = CreateFrame("Frame", nil, main.HealthBarsContainer.HealthBar)
        segment.Fill = segment:CreateTexture()
        segment.Fill.RemoveMaskTexture = function(self, mask) self.removedMask = mask end
        main.HealthBarsContainer.HealthBar[name] = segment
    end
    main.HealthBarsContainer.HealthBar.TotalAbsorbBar.TiledFillOverlay = main.HealthBarsContainer.HealthBar.TotalAbsorbBar:CreateTexture()
    main.HealthBarsContainer.HealthBar.TotalAbsorbBar.TiledFillOverlay.RemoveMaskTexture = function(self, mask) self.removedMask = mask end
    main.ManaBarArea = CreateFrame("Frame", nil, main)
    main.ManaBarArea.ManaBar = unitBar(main.ManaBarArea)
    main.ManaBarArea.ManaBar.ManaBarMask = {}
    main.ManaBarArea.ManaBar._fillTexture.RemoveMaskTexture = function(self, mask) self.removedMask = mask end
    main.LevelBackgroundCircle = PlayerFrame:CreateTexture()
    main.ManaBarArea.ManaBar.ManaCostPredictionBar = CreateFrame("Frame", nil, main.ManaBarArea.ManaBar)
    local manaCost = main.ManaBarArea.ManaBar.ManaCostPredictionBar:CreateTexture()
    manaCost.RemoveMaskTexture = function(self, mask) self.removedMask = mask end
    manaCost.SetAtlas = function(self, atlas) self._atlas = atlas end
    main.ManaBarArea.ManaBar.ManaCostPredictionBar.Fill = manaCost
    M.combat = true
    ns.modules.playerframe:Refresh()
    check(not PlayerFrame.fuiPlayerSkin, "player frame styling waits until combat ends")
    M.combat = false
    M.fire("PLAYER_REGEN_ENABLED")
    check(PlayerFrame.fuiPlayerSkin and PlayerFrame.PlayerFrameContainer.FrameTexture:GetAlpha() == 0,
        "player frame receives the same gold panels while retaining native elements")
    -- A small copy of the player's auras on the frame (2026-12-09)
    do
        local oldGet, oldBuff = C_UnitAuras and C_UnitAuras.GetAuraDataByIndex, BuffFrame
        BuffFrame = CreateFrame("Frame", "BuffFrame", UIParent)
        BuffFrame:SetPoint("TOPRIGHT", UIParent, "TOPRIGHT", -200, -10)
        C_UnitAuras = C_UnitAuras or {}
        C_UnitAuras.GetAuraDataByIndex = function(unit, index, filter)
            if unit ~= "player" then return end
            if filter == "HARMFUL" and index <= 2 then return { icon = 136207, applications = index == 1 and 3 or 0, dispelName = "Magic" } end
            if filter == "HELPFUL" and index <= 10 then return { icon = 135987 } end
        end
        ns.modules.playerauracopy:Refresh()
        local panel = PlayerFrame.fuiPlayerSkin.panel
        local copy = ForeverUIPlayerAuraCopy
        local debuffs, buffs = copy.cells.HARMFUL, copy.cells.HELPFUL
        local dPoint, dRelative, dAnchor = debuffs[1]:GetPoint()
        local bPoint, bRelative, bAnchor, _, bY = buffs[1]:GetPoint()
        local _, _, _, _, b9Y = buffs[9]:GetPoint()
        check(dPoint == "BOTTOMLEFT" and dRelative == panel and dAnchor == "TOPLEFT" and debuffs[2]:IsShown()
            and not debuffs[3] and debuffs[1].count:GetText() == "3",
            "the player's debuffs sit in a small row above the player frame")
        check(bPoint == "TOPLEFT" and bRelative == panel and bAnchor == "BOTTOMLEFT" and buffs[10]:IsShown()
            and b9Y < bY, "the player's buffs sit below the player frame and wrap downward")
        local _, rightRelative = BuffFrame:GetPoint()
        check(rightRelative == UIParent, "the game's own buff frame stays in the top right")
        C_UnitAuras.GetAuraDataByIndex = function() end
        M.combat = true
        ns.modules.playerauracopy:Refresh()
        check(buffs[10]:IsShown() and debuffs[2]:IsShown(),
            "in combat, when the game stops sharing auras, the copy keeps what it last saw")
        buffs[3].expiry = M.clock - 1
        copy:GetScript("OnUpdate")(copy, 1)
        local _, _, _, closedX = buffs[4]:GetPoint()
        local _, _, _, ninthX, ninthY = buffs[9]:GetPoint()
        check(not buffs[3]:IsShown() and closedX == 2 * 20 and ninthX == 7 * 20 and ninthY == -4,
            "a remembered buff that runs out leaves no gap: the rest close up")
        M.combat = false
        ns.modules.playerauracopy:Refresh()
        check(not buffs[1]:IsShown() and not debuffs[1]:IsShown(), "the copy empties when the auras end")
        C_UnitAuras.GetAuraDataByIndex, BuffFrame = oldGet, oldBuff
    end
    -- The objective tracker: minimised at login, dark-and-gold headers (2026-12-09)
    do
        local function trackerHeader(parent)
            local header = CreateFrame("Frame", nil, parent)
            header.Background = header:CreateTexture()
            header.Text = header:CreateFontString()
            header.MinimizeButton = CreateFrame("Button", nil, header)
            local arrow = header.MinimizeButton:CreateTexture()
            arrow.SetAtlas = function(self, atlas) self._atlas = atlas end
            arrow.SetVertexColor = function(self, r, g, b) self._tint = { r, g, b } end
            header.MinimizeButton.GetNormalTexture = function() return arrow end
            header.MinimizeButton.arrow = arrow
            return header
        end
        ObjectiveTrackerFrame = CreateFrame("Frame", "ObjectiveTrackerFrame", UIParent)
        ObjectiveTrackerFrame.Header = trackerHeader(ObjectiveTrackerFrame)
        ObjectiveTrackerFrame.collapses = 0
        ObjectiveTrackerFrame.SetCollapsed = function(self, collapsed)
            self.isCollapsed = collapsed
            self.collapses = self.collapses + 1
        end
        ObjectiveTrackerFrame.IsCollapsed = function(self) return self.isCollapsed end
        ObjectiveTrackerFrame.Update = function() end
        QuestObjectiveTracker = CreateFrame("Frame", "QuestObjectiveTracker", ObjectiveTrackerFrame)
        QuestObjectiveTracker.Header = trackerHeader(QuestObjectiveTracker)
        M.fire("PLAYER_ENTERING_WORLD", false, false)
        check(ObjectiveTrackerFrame.collapses == 0, "a loading screen doesn't minimise the objective tracker")
        M.fire("PLAYER_ENTERING_WORLD", true, false)
        check(ObjectiveTrackerFrame.isCollapsed == true and ObjectiveTrackerFrame.collapses == 1,
            "the objective tracker starts minimised at login")
        ObjectiveTrackerFrame.isCollapsed = false
        M.combat = true
        M.fire("PLAYER_ENTERING_WORLD", false, true)
        check(ObjectiveTrackerFrame.isCollapsed == false, "minimising waits for combat to end")
        M.combat = false
        M.fire("PLAYER_REGEN_ENABLED")
        check(ObjectiveTrackerFrame.isCollapsed == true, "and happens after a /reload once combat ends")
        local quests = QuestObjectiveTracker.Header
        check(ObjectiveTrackerFrame.Header.Background:GetAlpha() == 0 and quests.Background:GetAlpha() == 0
            and ObjectiveTrackerFrame.Header.fuiTrackerPanel and quests.fuiTrackerPanel
            and quests.MinimizeButton.fuiTrackerStyled,
            "the tracker headers get the dark-and-gold panel instead of their banner")
        local mainHeader = ObjectiveTrackerFrame.Header
        local _, _, _, buttonX = mainHeader.MinimizeButton:GetPoint()
        check(mainHeader.fuiTrackerPanel:GetHeight() == 18 and mainHeader.fuiTrackerLabel:GetText() == "Quests"
            and mainHeader.Text:GetAlpha() == 0 and mainHeader.MinimizeButton:GetWidth() == 14
            and select(2, mainHeader.MinimizeButton:GetPoint()) == mainHeader.fuiTrackerPanel and buttonX == -3
            and quests.Text:GetAlpha() == 1 and not quests.fuiTrackerLabel,
            "the tracker's own header is a compact strip reading Quests; section headers keep their text")
        local tabPoint, tabRelative, tabAnchor = mainHeader.fuiTrackerPanel:GetPoint()
        check(mainHeader.fuiTrackerPanel:GetWidth() == 96 and tabPoint == "RIGHT" and tabRelative == mainHeader
            and tabAnchor == "RIGHT" and mainHeader.fuiTrackerPanel:IsShown(),
            "minimised, the Quests tab is short and centred in the header, not reaching above it")
        ObjectiveTrackerFrame:SetCollapsed(false)
        local hiddenExpanded = not mainHeader.fuiTrackerPanel:IsShown()
        ObjectiveTrackerFrame:SetCollapsed(true)
        check(hiddenExpanded and mainHeader.fuiTrackerPanel:IsShown(),
            "expanded there's only one Quests bar: the tab hides and comes back when minimised")
        local tinted = quests.MinimizeButton.arrow._tint
        quests.MinimizeButton.arrow._tint = nil
        quests.MinimizeButton.arrow:SetAtlas("ui-questtrackerbutton-expand-section")
        local retinted = quests.MinimizeButton.arrow._tint
        check(tinted and tinted[1] == ns.C.bright[1] and retinted and retinted[3] == ns.C.bright[3],
            "the minimise arrow stays gold when it changes")
        ObjectiveTrackerFrame, QuestObjectiveTracker = nil, nil
    end
    do
        local health = main.HealthBarsContainer.HealthBar
        local oldWidth, oldSecret = health.GetWidth, ns.Secret
        local nameWidth, powerWidth = PlayerName:GetWidth(), main.ManaBarArea.ManaBar:GetWidth()
        health.GetWidth = function() return 99123 end
        ns.Secret = function(value) return value == 99123 or oldSecret(value) end
        local ok = pcall(PlayerFrame_UpdatePlayerNameTextAnchor)
        check(ok and PlayerName:GetWidth() == nameWidth and main.ManaBarArea.ManaBar:GetWidth() == powerWidth,
            "secret player-bar width is not compared or applied during name-anchor updates")
        health.GetWidth, ns.Secret = oldWidth, oldSecret
        PlayerName:SetWidth(1)
        PlayerFrame_UpdatePlayerNameTextAnchor()
        check(PlayerName:GetWidth() == health:GetWidth() - 12,
            "the player-bar layout realigns on the next non-secret update")
    end
    local pp, pr, pa, px, py = PlayerFrame.PlayerFrameContainer.PlayerPortrait:GetPoint()
    local mp, mr = PlayerFrame.PlayerFrameContainer.PlayerPortraitMask:GetPoint()
    local lp, lr = main.LevelBackgroundCircle:GetPoint()
    check(pp == "RIGHT" and pr == PlayerFrame.fuiPlayerSkin.body and pa == "LEFT" and px == -4 and py == 0
        and mp == "TOPLEFT" and mr == PlayerFrame.PlayerFrameContainer.PlayerPortrait
        and lp == "CENTER" and lr == PlayerFrame.PlayerFrameContainer.PlayerPortrait,
        "the player portrait, mask and level badge align with the panel")
    local pfp, pfr, pfa, pfx, pfy = PlayerFrame.PlayerFrameContainer.FrameFlash:GetPoint()
    check(pfp == "TOPLEFT" and pfr == PlayerFrame.PlayerFrameContainer.PlayerPortrait and pfa == "TOPLEFT"
        and pfx == -4 and pfy == 4, "player combat glow surrounds the moved portrait")
    local sp, sr, sa = main.StatusTexture:GetPoint()
    check(sp == "TOPLEFT" and sr == PlayerName and sa == "TOPLEFT" and main.StatusTexture:GetAlpha() == 0,
        "native status artwork is transparent and stays inside the name area")
    resting = true
    PlayerFrame_UpdateStatus()
    check(main.StatusTexture:GetAlpha() == 0 and main.StatusTexture._color[4] == 0
        and not main.StatusTexture.fuiCombatName:IsShown(), "resting cannot show the native yellow bar")
    resting = false
    PlayerFrame.inCombat = true
    PlayerFrame_UpdateStatus()
    check(main.StatusTexture:GetAlpha() == 0 and main.StatusTexture.fuiCombatName:IsShown(),
        "combat uses a separate red status tint")
    PlayerFrame.inCombat = false
    IsResting, PlayerFrame_UpdateStatus = oldResting, oldUpdateStatus
    PlayerFrame_UpdatePlayerNameTextAnchor = oldNameAnchor
    local originalScale = TargetFrame.GetEffectiveScale
    TargetFrame.GetEffectiveScale = function() return 0.8 end
    ns.modules.targetframe:Refresh()
    local _, _, _, targetGap = TargetFrame.TargetFrameContainer.Portrait:GetPoint()
    check(math.abs(targetGap * 0.8 + px) < 0.001,
        "player and target portraits have mirrored on-screen spacing at different scales")
    TargetFrame.GetEffectiveScale = originalScale
    ns.modules.targetframe:Refresh()
    check(main.HealthBarsContainer.HealthBar._fillTexture.removedMask == main.HealthBarsContainer.HealthBarMask
        and main.ManaBarArea.ManaBar._fillTexture.removedMask == main.ManaBarArea.ManaBar.ManaBarMask,
        "player health and resource fills are not clipped by native portrait-shaped masks")
    for _, name in ipairs({"MyHealPredictionBar", "OtherHealPredictionBar", "TotalAbsorbBar", "HealAbsorbBar"}) do
        check(main.HealthBarsContainer.HealthBar[name].Fill.removedMask == main.HealthBarsContainer.HealthBarMask,
            name .. " fills the rectangular health bar without its old mask")
        check(main.HealthBarsContainer.HealthBar[name].Fill._texture == unitFill,
            name .. " uses the same full-height texture as health")
    end
    check(main.HealthBarsContainer.HealthBar.TotalAbsorbBar.TiledFillOverlay.removedMask == main.HealthBarsContainer.HealthBarMask
        and manaCost.removedMask == main.ManaBarArea.ManaBar.ManaBarMask,
        "absorb and mana cost predictions use the full bar height")
    check(main.HealthBarsContainer.HealthBar._fill == unitFill and main.ManaBarArea.ManaBar._fill == unitFill,
        "player health and power bars use the shared shaded fill")
    check(#main.HealthBarsContainer.HealthBar.fuiUnitBar.edge == 4 and #main.ManaBarArea.ManaBar.fuiUnitBar.edge == 4,
        "player health and power have subtle full-bar borders")
    local _, _, insetY = main.ManaBarArea.ManaBar.fuiUnitBar.edge[3]:GetPoint(1)
    check(insetY == -1, "bar border corners do not paint over themselves")
    check(main.ManaBarArea.ManaBar:GetHeight() == 12 and targetMain.ManaBar:GetHeight() == 12
        and manaCost._color[1] == 0.98 and manaCost._color[2] == 0.72,
        "player and target power bars are taller and player spell cost is high contrast")
    manaCost:SetAtlas("native-mana-cost")
    check(manaCost._color[1] == 0.98 and manaCost._color[3] == 0.20,
        "spell cost remains high contrast when the native atlas is refreshed")
    main.HealthBarsContainer.HealthBar:SetStatusBarTexture("native-atlas")
    main.ManaBarArea.ManaBar:SetStatusBarTexture("native-atlas")
    check(main.HealthBarsContainer.HealthBar._fill == unitFill and main.ManaBarArea.ManaBar._fill == unitFill
        and main.ManaBarArea.ManaBar.fuiUnitBar.shade ~= nil,
        "player health and power keep the same shading after native updates")
    main.HealthBarsContainer.HealthBar:SetStatusBarColor(0, 0, 1)
    check(main.HealthBarsContainer.HealthBar._fillColor[2] > main.HealthBarsContainer.HealthBar._fillColor[3],
        "player health remains green after a native color update")
    local playerSkin = PlayerFrame.fuiPlayerSkin
    ns.modules.playerframe:Refresh()
    check(PlayerFrame.fuiPlayerSkin == playerSkin, "player frame styling is not duplicated")
    check(playerSkin.portrait._texture:find("unit%-portrait%-ring%.tga"),
        "player portrait has a round gold rim instead of a square outline")
    PetFrame = CreateFrame("Button", "PetFrame", PlayerFrame)
    PetFrame.Portrait = PetFrame:CreateTexture()
    PetFrameTexture = PetFrame:CreateTexture()
    PetName = PetFrame:CreateFontString()
    PetFrameHealthBar = unitBar(PetFrame)
    PetFrameManaBar = unitBar(PetFrame)
    M.fire("UNIT_PET", "player")
    check(PetFrame.fuiPetSkin and PetFrameTexture:GetAlpha() == 0
        and PetFrame.fuiPetSkin.portrait._texture:find("unit%-portrait%-ring%.tga"),
        "pet uses a matching panel and round portrait rim")
    check(PetFrameHealthBar._fill == unitFill and PetFrameManaBar._fill == unitFill,
        "pet health and power bars use the shared shaded fill")
    PartyFrame = CreateFrame("Frame", "PartyFrame", UIParent)
    local member = CreateFrame("Button", nil, PartyFrame)
    member.Name, member.Portrait, member.Texture = member:CreateFontString(), member:CreateTexture(), member:CreateTexture()
    member.HealthBarContainer = CreateFrame("Frame", nil, member)
    member.HealthBarContainer.HealthBar = unitBar(member.HealthBarContainer)
    member.ManaBar = unitBar(member)
    member.UpdateArt = function(self)
        self.HealthBarContainer.HealthBar._fill = "native"
        self.ManaBar._fill = "native"
    end
    PartyFrame.GetPartyMemberFrame = function(_, i) if i == 1 then return member end end
    M.fire("GROUP_ROSTER_UPDATE")
    check(member.fuiPartySkin and member.Texture:GetAlpha() == 0
        and member.HealthBarContainer.HealthBar._fill == unitFill and member.ManaBar._fill == unitFill,
        "party members use the matching panels and bars")
    do
        local badge = member.fuiPartySkin.role
        local savedRole, savedKind, savedInside = _G.UnitGroupRolesAssigned, M.instanceKind, _G.IsInInstance
        _G.IsInInstance = function() return M.instanceKind ~= nil, M.instanceKind or "none" end
        _G.UnitGroupRolesAssigned = function(unit) return unit == "party1" and "HEALER" or "NONE" end
        M.instanceKind = nil
        M.fire("GROUP_ROSTER_UPDATE")
        check(badge and not badge:IsShown(), "no role badge outside dungeons and raids")
        M.instanceKind = "party"
        M.fire("PLAYER_ENTERING_WORLD")
        check(badge:IsShown(), "a dungeon shows the party member's role badge")
        _G.UnitGroupRolesAssigned = function() return "NONE" end
        M.fire("PLAYER_ROLES_ASSIGNED")
        check(not badge:IsShown(), "no badge for a member without a role")
        _G.UnitGroupRolesAssigned, M.instanceKind, _G.IsInInstance = savedRole, savedKind, savedInside
        ns.UpdatePartyRoles()
    end
    member:UpdateArt()
    check(member.HealthBarContainer.HealthBar._fill == unitFill and member.ManaBar._fill == unitFill,
        "party bars remain shaded after the native art updates")
    local partySkin = member.fuiPartySkin
    ns.modules.partyframe:Refresh()
    check(member.fuiPartySkin == partySkin, "reused party frames are not styled twice")
end
local xp = ns.modules.xpbar
do
    local savedLog, savedReward = C_QuestLog, GetQuestLogRewardXP
    C_QuestLog = {
        GetNumQuestLogEntries = function() return 3 end,
        GetInfo = function(i) return ({ { questID = 1 }, { questID = 2 }, { questID = 3 } })[i] end,
        IsComplete = function(id) return id ~= 2 end,
    }
    GetQuestLogRewardXP = function(id) return id == 1 and 5000 or nil end
    xp.xp:SetWidth(312)
    M.fire("QUEST_LOG_UPDATE")
    check(xp.questXP == 5000 and xp.questCount == 1 and xp.xp.quest:IsShown()
        and math.abs(xp.xp.quest:GetWidth() - 310 * 5000 / 31200) < 0.01,
        "completed known quest XP appears after the earned XP")
    local topPoint, topOwner, topAnchor, _, topY = xp.xp.quest:GetPoint(1)
    local bottomPoint, bottomOwner, bottomAnchor, _, bottomY = xp.xp.quest:GetPoint(2)
    check(topPoint == "TOPLEFT" and topOwner == xp.xp and topAnchor == "TOPLEFT" and topY == -1
        and bottomPoint == "BOTTOMLEFT" and bottomOwner == xp.xp and bottomAnchor == "BOTTOMLEFT" and bottomY == 1
        and xp.xp.questSheen:IsShown() and xp.xp.questShade:IsShown(),
        "quest XP uses the full inner bar height with matching shading")
    ns.O().qolQuestXP = false; xp:Update()
    check(not xp.xp.quest:IsShown() and not xp.xp.questSheen:IsShown() and not xp.xp.questShade:IsShown(),
        "quest XP indicator and shading can be turned off")
    ns.O().qolQuestXP = nil
    C_QuestLog, GetQuestLogRewardXP = savedLog, savedReward
    xp:Update()
end
check(StatusTrackingBarManager:GetParent() == UIParent and StatusTrackingBarManager:GetAlpha() == 0,
    "the native status bars are invisible without reparenting the layout-managed frame")
check(xp.holder:IsShown() and xp.xp:IsShown() and not xp.rep:IsShown(), "levelling, no faction watched: just the XP bar")
check(xp.xp.edge and #xp.xp.edge == 4 and not xp.xp.fuiPanel.lines[1]:IsShown(),
    "the XP bar has one visible gold outline above its fill")
check(xp.xp.text:GetText():find("12,450 / 31,200", 1, true) and xp.xp.text:GetText():find("8,200 rested", 1, true),
    "it says the XP and rested: " .. xp.xp.text:GetText())
do
    xp.xp:SetWidth(312)
    xp:Update()
    local restPoint, restRelative, restAnchor = xp.xp.rest:GetPoint(1)
    local endPoint, endRelative, endAnchor = xp.xp.rest:GetPoint(2)
    check(restPoint == "TOPLEFT" and restRelative == xp.xp.fill and restAnchor == "TOPLEFT"
        and endPoint == "BOTTOMRIGHT" and endRelative == xp.xp.fill and endAnchor == "BOTTOMRIGHT"
        and xp.xp.rest:IsShown() and math.abs(xp.xp.fill:GetWidth() - 310 * 12450 / 31200) < 0.01,
        "rested blue overlays exactly the earned XP fill")
    local saved = M.xp.rested
    M.xp.rested = 999999
    xp:Update()
    check(xp.xp.rest:IsShown() and math.abs(xp.xp.fill:GetWidth() - 310 * 12450 / 31200) < 0.01,
        "additional rested XP does not change the earned XP width")
    M.xp.rested = 0
    xp:Update()
    check(not xp.xp.rest:IsShown(), "the rested segment hides when no rested XP remains")
    M.xp.rested = saved
    xp:Update()
end
check(xp.holder:GetWidth() == 1920 * 0.7, "uses a compact fallback width before action bar geometry is available")
do
    local old1, old12 = ActionButton1, ActionButton12
    local function measured(x)
        return { IsVisible = function() return true end, GetCenter = function() return x, 100 end,
            GetLeft = function() return x - 20 end, GetRight = function() return x + 20 end,
            GetTop = function() return 120 end, GetEffectiveScale = function() return UIParent:GetEffectiveScale() end }
    end
    ActionButton1, ActionButton12 = measured(300), measured(740)
    xp:UpdateLayout()
    local point, relative, relativePoint, x, y = xp.holder:GetPoint()
    check(xp.holder:GetWidth() == 480 and point == "BOTTOM" and relative == UIParent
        and relativePoint == "BOTTOMLEFT" and x == 520 and y == 122,
        "XP bar matches horizontal action bar bounds and sits above it")
    ns.db.pos.xpbar = { x = 10, y = 20 }
    xp.holder:ClearAllPoints(); xp.holder:SetPoint("CENTER", UIParent, "BOTTOMLEFT", 10, 20)
    ActionButton12 = measured(840)
    xp:UpdateLayout()
    local savedPoint, _, _, savedX, savedY = xp.holder:GetPoint()
    check(xp.holder:GetWidth() == 580 and savedPoint == "CENTER" and savedX == 570 and savedY == 20,
        "a manually moved XP bar keeps its height and aligns horizontally")
    ns.db.pos.xpbar = nil
    ActionButton1, ActionButton12 = old1, old12
end
M.watched = { factionID = 72, name = "Stormwind", reaction = 5, currentReactionThreshold = 3000, nextReactionThreshold = 9000, currentStanding = 5400 }
M.fire("UPDATE_FACTION")
check(xp.rep:IsShown() and xp.rep.text:GetText():find("Stormwind    Friendly    2,400 / 6,000", 1, true),
    "watching Stormwind: a reputation bar too: " .. xp.rep.text:GetText())
M.player.level = 60
M.fire("PLAYER_LEVEL_UP")
check(not xp.xp:IsShown() and xp.rep:IsShown() and xp.rep:GetHeight() == 14, "at max level the reputation bar takes its place")
M.watched = nil
M.fire("UPDATE_FACTION")
check(not xp.holder:IsShown(), "max level, nothing watched: no bar at all")
M.player.level = 34
M.fire("PLAYER_LEVEL_UP")

-- micro menu and bags
check(MicroMenu.BorderArt:GetAlpha() == 0 and MicroMenu.BackgroundArt:GetAlpha() == 0, "the micro menu's frame art is gone")
check(ns.modules.micro.strip.fuiPanel ~= nil, "the micro buttons sit on a dark strip with the gold edge")
local p = { ns.modules.micro.strip:GetPoint() }
check(p[1] == "BOTTOMLEFT" and p[2] == UIParent, "the micro menu goes bottom left")
check(MicroMenuContainer:GetAlpha() == 0 and #ns.modules.micro.buttons == 12
    and ns.db.opts.microColumns == 6 and ns.modules.micro.strip:GetHeight() == 2 * ns.modules.micro.buttons[1]:GetHeight() + 6,
    "the original row is hidden and twelve buttons fit in two rows")
check(GuildMicroButton._mouse == false and CharacterMicroButton._mouse == false
    and SpellbookMicroButton._mouse == false and MainMenuBarBackpackButton._mouse == false,
    "hidden native menu and bag buttons do not intercept mouse clicks")
for i, button in ipairs(ns.modules.micro.buttons) do
    local point, _, _, x, y = button:GetPoint()
    check(point == "TOPLEFT" and x == 2 + ((i - 1) % 6) * (button:GetWidth() + 2)
        and y == -2 - math.floor((i - 1) / 6) * (button:GetHeight() + 2)
        and button.fuiTarget and ((i == 7 and button.fuiGuildAction) or (button:GetAttribute("type1") == "click"
        and button:GetAttribute("clickbutton") == button.fuiTarget)) and button.fuiIcon._texture and not button.fuiLabel:IsShown(),
        "menu cell " .. i .. " has a custom icon and game action")
end
local legacy, bags = ns.modules.micro.buttons[5], ns.modules.micro.buttons[12]
do
    TalentMicroButtonAlert = CreateFrame("Frame", nil, UIParent)
    ns.modules.micro:AlignTalentAlert()
    local point, anchor, relativePoint = TalentMicroButtonAlert:GetPoint()
    check(point == "BOTTOM" and anchor == ns.modules.micro.buttons[4] and relativePoint == "TOP",
        "talent reminder is anchored above the visible Talents button")
    TalentMicroButtonAlert = nil
    local oldHelpTip = HelpTip
    local tip = CreateFrame("Frame", nil, UIParent)
    tip.info = { system = "MicroButtons" }
    tip.relativeRegion = TalentMicroButton
    tip.AnchorAndRotate = function(self) self.anchored = true end
    HelpTip = { Point = { TopEdgeCenter = 2 }, Alignment = { Center = 2 }, framePool = {
        EnumerateActive = function() local done; return function() if not done then done = true; return tip end end end,
    } }
    ns.modules.micro:AlignTalentAlert()
    local tipPoint, tipAnchor, tipRelative = tip:GetPoint()
    check(tipPoint == "BOTTOM" and tipAnchor == ns.modules.micro.buttons[4] and tipRelative == "TOP",
        "pooled talent reminder follows the visible Talents button")
    check(tip.relativeRegion == TalentMicroButton and tip.info.targetPoint == nil and not tip.anchored,
        "the shared HelpTip pool is only re-anchored, never written to, so it stays untainted")
    HelpTip = oldHelpTip
end
local expected = { CharacterMicroButton, ProfessionMicroButton, SpellbookMicroButton, TalentMicroButton,
    LegacyMicroButton, QuestLogMicroButton, GuildMicroButton, LFDMicroButton,
    CollectionsMicroButton, StoreMicroButton, QuickJoinToastButton, MainMenuBarBackpackButton }
for i, target in ipairs(expected) do
    check(ns.modules.micro.buttons[i].fuiTarget == target, "micro menu button " .. i .. " follows the requested order")
end
check(ns.modules.micro.buttons[9].fuiIcon._texture:find("collections%-minimal")
    and ns.modules.micro.buttons[10].fuiIcon._texture:find("shop%-minimal"),
    "collections and shop use their own minibar icons")
do
    local strip = ns.modules.micro.strip
    local bounds, getLeft, getBottom = ns.ActionBarBounds, strip.GetLeft, strip.GetBottom
    ns.ActionBarBounds = function() return 100, 1400, 200, 40 end
    strip.GetLeft = function() return 10 end
    strip.GetBottom = function() return 40 end
    ns.modules.micro:FitSingleRow()
    local _, _, _, _, y = strip:GetPoint()
    local action = MultiBarBottomLeftButton1 or ActionButton1
    local button = ns.modules.micro.buttons[1]
    check(math.abs(button:GetWidth() * strip:GetEffectiveScale() - action:GetWidth() * action:GetEffectiveScale()) < 0.01
        and math.abs(button:GetHeight() * strip:GetEffectiveScale() - action:GetHeight() * action:GetEffectiveScale()) < 0.01
        and y > 200, "full-size two-row micro menu moves above the action bars when it cannot fit beside them")
    ns.db.pos.micro = { x = 100, y = 40 }
    strip:ClearAllPoints()
    strip:SetPoint("CENTER", UIParent, "BOTTOMLEFT", 100, 40)
    ns.modules.micro:FitSingleRow()
    local point, _, _, savedX, savedY = strip:GetPoint()
    check(point == "CENTER" and savedX == 100 and savedY == 40,
        "automatic fitting preserves a saved Edit Mode position even when it overlaps the action bars")
    ns.db.pos.micro = nil
    ns.ActionBarBounds, strip.GetLeft, strip.GetBottom = bounds, getLeft, getBottom
end
do
    local strip = ns.modules.micro.strip
    local savedBounds = ns.ActionBarBounds
    ns.ActionBarBounds = function() return 500, 1400, 200, 40 end
    local savedLeft, savedTop, savedScale = xp.holder.GetLeft, xp.holder.GetTop, xp.holder.GetEffectiveScale
    xp.holder.GetLeft = function() return 500 end
    xp.holder.GetTop = function() return 216 end
    xp.holder.GetEffectiveScale = function() return UIParent:GetEffectiveScale() end
    ns.db.opts.microFit = true
    ns.modules.micro:FitBesideXP()
    local point, _, _, x, y = strip:GetPoint()
    check(math.abs(strip:GetWidth() - 478) < 0.01 and point == "BOTTOMLEFT" and math.abs(x - 12) < 0.01 and y == 40,
        "micro menu fits left of XP and aligns its bottom to the action bars")
    check(math.abs(ns.modules.micro.buttons[1]:GetWidth() - ns.modules.micro.buttons[1]:GetHeight()) < 0.01,
        "micro menu cells are square")
    ns.ActionBarBounds = savedBounds
    xp.holder.GetLeft, xp.holder.GetTop, xp.holder.GetEffectiveScale = savedLeft, savedTop, savedScale
    ns.db.opts.microFit = false
end
check(legacy.fuiTarget == LegacyMicroButton and bags.fuiTarget == MainMenuBarBackpackButton,
    "Legacy and Bags use their own native buttons")
LegacyMicroButton._enabled = false
ns.modules.micro.strip._scripts.OnUpdate(ns.modules.micro.strip, 0.2)
check(legacy.fuiLocked and legacy.fuiLockText:IsShown(), "Legacy shows lock text while its native button is disabled")
LegacyMicroButton._enabled = true
ns.modules.micro.strip._scripts.OnUpdate(ns.modules.micro.strip, 0.2)
check(not legacy.fuiLocked and not legacy.fuiLockText:IsShown(), "Legacy becomes available when its native button unlocks")
do
    local oldTraits, oldClass, oldUnspent = C_Traits, C_ClassTalents, GetNumUnspentTalents
    local talentPoints, legacyPoints = 2, 1
    C_ClassTalents = { GetActiveConfigID = function() return 77 end }
    C_Traits = { GetConfigInfo = function() return { treeIDs = { 12 } } end,
        GetConfigIDByTreeID = function(tree) if tree == 1187 then return 88 end end,
        GetTreeCurrencyInfo = function(config, tree)
            if config == 77 and tree == 12 then return { { quantity = talentPoints } } end
            if config == 88 and tree == 1187 then return { { quantity = legacyPoints } } end
            return {}
        end }
    GetNumUnspentTalents = function() return 0 end
    ns.modules.micro:UpdatePointAlerts()
    ns.modules.micro.strip._scripts.OnUpdate(ns.modules.micro.strip, 0.2)
    check(ns.modules.micro.buttons[4].fuiPointPulse:IsShown() and legacy.fuiPointPulse:IsShown(),
        "talent and legacy icons pulse when their separate trees have unspent points")
    talentPoints, legacyPoints = 0, 0
    ns.modules.micro:UpdatePointAlerts()
    ns.modules.micro.strip._scripts.OnUpdate(ns.modules.micro.strip, 0.2)
    check(not ns.modules.micro.buttons[4].fuiPointPulse:IsShown() and not legacy.fuiPointPulse:IsShown(),
        "point flashes stop after points are spent")
    C_Traits, C_ClassTalents, GetNumUnspentTalents = oldTraits, oldClass, oldUnspent
    ns.modules.micro:UpdatePointAlerts()
end
check(BagsBar:GetParent() == ns.hider, "the bag bar is hidden without changing key bindings")
local friends = ns.modules.micro.friends
check(not friends.fuiCount and friends.fuiIcon:GetWidth() > 0,
    "the Friends icon has no count and uses the standard icon layout")
check(QuickJoinToastButton:GetAlpha() == 0 and QuickJoinToastButton:GetParent() == MicroMenu
    and friends:GetAttribute("clickbutton") == QuickJoinToastButton, "the hidden social icon remains the native Friends click target")
check(ChatFrameMenuButton:GetAlpha() == 0 and ChatFrameChannelButton:GetAlpha() == 0 and TextToSpeechButton:GetAlpha() == 0,
    "the chat-side menu, channel and voice icons are visually hidden")
check(not ChatFrame1.fuiPanel and not ChatFrame1.fuiChatOutline and not ChatFrame1Tab.fuiPanel and ChatFrame1EditBox.fuiPanel,
    "chat and tabs have no outline and the input has a gold panel")
check(ChatFrame1.Background:GetAlpha() == 0, "the oversized native chat background is hidden")
check(ChatFrame1.fuiChatShade and ChatFrame1.fuiChatShade._color[4] == 0.10,
    "chat gets a faint dark background confined to the message area")
check(OneForAllDB.qol.copyChat == false, "OneForAll copy buttons are disabled before login")
check(not M.copyChatButton:IsShown(), "the existing anonymous copy button is hidden")
check(ChatFrame1.buttonFrame.Background:GetAlpha() == 0, "the separate chat side panel background is hidden")
check(ChatFrame1.ScrollBar.fuiGoldScroll, "the native scrollbar receives a gold track and thumb")
check(ChatFrame1.ScrollBar.Back.Texture:GetAlpha() == 0 and ChatFrame1.ScrollBar.Forward.Texture:GetAlpha() == 0
    and ChatFrame1.ScrollBar.Back.fuiGoldArrow._texture:find("scroll%-arrow%-up")
    and ChatFrame1.ScrollBar.Forward.fuiGoldArrow._texture:find("scroll%-arrow%-down"),
    "native scrollbar arrows are replaced by custom gold arrows")
check(ChatFrame1.ScrollToBottomButton.fuiGoldArrow and ChatFrame1.ScrollToBottomButton._normal:GetAlpha() == 0,
    "the native scroll arrow is replaced by a gold chevron")
check(ChatFrame1EditBox:GetHeight() == 24 and ChatFrame1EditBox.fuiPanel.edge == 1.4,
    "the input has a compact height and a stronger gold edge")
check(ChatFrame1._font == "Fonts/ChatNormal.ttf" and ChatFrame1._fontSize == 16 and ChatFrame1._fontFlags == "OUTLINE"
    and ChatFrame1EditBox._font == "Fonts/ForeverUITest.ttf" and ChatFrame1EditBox._fontSize == 14,
    "chat messages use the chat font, input uses the UI font, and sizes and flags are preserved")
local editPoint, editAnchor, editRelative, _, editY = ChatFrame1EditBox:GetPoint()
check(editPoint == "TOPLEFT" and editAnchor == ChatFrame1 and editRelative == "BOTTOMLEFT" and editY == -4,
    "chat input sits below the newest message with a gap")
do
    local edit = CreateFrame("EditBox", "FuiTestEditBox", UIParent)
    local header = edit:CreateFontString()
    header.GetFont = function(self) return self._font, self._fontSize, self._fontFlags end
    header.SetFont = function(self, face, size, flags) self._font, self._fontSize, self._fontFlags = face, size, flags end
    header:SetFont("Fonts/ForeverUITest.ttf", 14, "")
    header:SetText("[1. General - Stonetalon Mountains]")
    header.GetWidth = function() return 60 end
    edit.header = header
    local insets
    edit.SetTextInsets = function(_, l) insets = l end
    ns.CompactChatHeader(edit)
    local _, size = header:GetFont()
    check(header:GetText() == "[1. General]" and size == 9 and insets == 75,
        "the chat input's channel label is small, drops the zone, and typing starts right after it")
    header:SetText("[Guild]"); ns.CompactChatHeader(edit)
    check(header:GetText() == "[Guild]", "other channel labels are left as they are")
end
check(ChatFrame1Tab.Left:GetAlpha() == 0 and ChatFrame1EditBox.Left:GetAlpha() == 0,
    "old tab and input artwork is removed")
check(ChatFrame1Tab.fuiUnderline:IsShown(), "the selected chat tab has an underline")
check(ChatFrame1EditBox.fuiPanel.bg:IsShown(), "the input styling remains visible when not typing")
local chatPanel = ChatFrame1Tab.fuiUnderline
M.fire("PLAYER_ENTERING_WORLD")
check(ChatFrame1Tab.fuiUnderline == chatPanel, "chat styling is not duplicated on refresh")

-- minimap
local mm = ns.modules.minimap
check(Minimap:GetParent() == mm.holder and Minimap._mask == "Interface\\Buttons\\WHITE8X8" and GetMinimapShape() == "SQUARE",
    "the minimap is square, in our frame")
MinimapCluster.UpdateMinimapConfig(MinimapCluster)
check(Minimap._mask == "Interface\\Buttons\\WHITE8X8", "and stays square when the game resets its mask")
check(MinimapCluster:GetParent() == ns.hider, "the game's minimap frame is put away")
check(mm.zone:GetText() == "Westfall" and mm.coords:GetText() == "52.4, 47.1", "zone above, coordinates below")
local stripPoint, stripRelative, stripAnchor, stripX, stripY = mm.strip:GetPoint(1)
check(stripPoint == "TOPLEFT" and stripRelative == mm.holder and stripAnchor == "BOTTOMLEFT"
    and stripX == 0 and stripY == -2, "minimap information strip sits below the map")
check(mm.strip.fuiPanel and mm.strip.fuiPanel.edge == 0.7 and mm.strip.fuiPanel.bg:IsShown(),
    "minimap information strip uses the shared dark and gold theme")
local statsPoint, statsRelative, statsRelativePoint = mm.stats:GetPoint(1)
check(statsPoint == "LEFT" and statsRelative == mm.coords and statsRelativePoint == "RIGHT",
    "minimap stats start after the coordinates")
do
    local oldDB, oldCommand, oldAdjusted = OpenMapTweaksDB, SlashCmdList.OPENMAPTWEAKS, ns.db.openMapQuestPinsAdjusted
    ns.db.openMapQuestPinsAdjusted = nil
    OpenMapTweaksDB = { pinZoom = 8, performance = true }
    SlashCmdList.OPENMAPTWEAKS = function(value) if value == "pins 1" then OpenMapTweaksDB.pinZoom = 1 end end
    ns.ConfigureOpenMapQuestPins()
    check(OpenMapTweaksDB.pinZoom == 1 and OpenMapTweaksDB.performance and ns.db.openMapQuestPinsAdjusted,
        "OpenMap quest pins stay visible at zone zoom while performance mode stays enabled")
    OpenMapTweaksDB.pinZoom = 4; ns.ConfigureOpenMapQuestPins()
    check(OpenMapTweaksDB.pinZoom == 4, "later OpenMap zoom preferences are respected")
    OpenMapTweaksDB, SlashCmdList.OPENMAPTWEAKS, ns.db.openMapQuestPinsAdjusted = oldDB, oldCommand, oldAdjusted
end
check(not mm.mail:IsShown(), "no mail, no mail icon")
M.mail = true
M.fire("UPDATE_PENDING_MAIL")
check(mm.mail:IsShown(), "mail: the icon shows")
do
    local pulse = mm.mail:GetScript("OnUpdate")
    local before = mm.mail.glow:GetAlpha()
    pulse(mm.mail, 1.5)
    check(mm.mail.glow:GetAlpha() > before, "mail icon gently pulses while mail is waiting")
    M.mail = false; mm:Mail()
    check(not mm.mail:IsShown() and mm.mail.glow:GetAlpha() == 0.12, "mail pulse resets when there is no new mail")
    M.mail = true; mm:Mail()
end
local mailPoint, mailOwner, mailRelative, mailX, mailY = mm.mail:GetPoint()
check(mailPoint == "TOPRIGHT" and mailOwner == mm.holder and mailRelative == "TOPLEFT" and mailX == -4 and mailY == -28,
    "mail indicator sits below the gathering filter to the left of the map")
local calPoint, calOwner, calRelative, calX, calY = mm.calendar:GetPoint()
check(calPoint == "TOPLEFT" and calOwner == mm.buttonRow and calRelative == "TOPLEFT"
    and calX == 3 * (mm.calendar:GetWidth() + 4) and calY == 0,
    "calendar is the fourth evenly spaced button")
local calendarOpened = false
ToggleCalendar = function() calendarOpened = true end
mm.calendar:Click()
check(calendarOpened, "calendar button opens the calendar")
check(#mm.gathered == 3 and M.lib1:GetParent() == mm.drawer and M.lib2:GetParent() == mm.drawer
    and M.ofa:GetParent() == mm.drawer and M.gameBtn:GetParent() == Minimap and mm.open.text:GetText() == "+3",
    "addon buttons go in the drawer, OneForAll's badge too (the game's stay): " .. #mm.gathered)
check(mm.open.icon and mm.open.icon._texture == "Interface\\AddOns\\ForeverUI\\Art\\addons.tga",
    "the addon drawer button has its own themed icon")
check(not mm.drawer.title and not mm.drawer.rule and M.lib1.fuiDrawerCell.fuiPanel
    and M.lib1.fuiDrawerHighlight, "addon drawer has gold cells and hover highlights without a heading or divider")
local openPoint, openRelative, openRelativePoint, openX, openY = mm.open:GetPoint()
check(openPoint == "TOPLEFT" and openRelative == mm.buttonRow and openRelativePoint == "TOPLEFT"
    and openX == 0 and openY == 0, "addon drawer button starts the row")
local goldPoint, goldOwner, goldAnchor, goldX = mm.gold:GetPoint()
check(goldPoint == "TOPLEFT" and goldOwner == mm.buttonRow and goldAnchor == "TOPLEFT"
    and goldX == mm.gold:GetWidth() + 4 and mm.gold:GetWidth() == mm.open:GetWidth() and mm.gold:GetParent() == mm.holder,
    "Forever Gold occupies the second cell, the same size as the others")
check(mm.settings == nil and mm.extraButtonRow == nil, "the encyclopedia button and the second row are gone")
check(mm.instanceGuide == nil, "the minimap has no Dungeon Journal shortcut")
do
    local oldGold, opened = ForeverGold, false
    ForeverGold = { ToggleUI = function() opened = true end }
    mm.gold:Click()
    check(opened, "Forever Gold shortcut opens the addon")
    ForeverGold = oldGold
end
check(mm.gold.icon._texture == "Interface\\AddOns\\ForeverGold\\Art\\gold-logo.tga",
    "the Forever Gold button uses Forever Gold's logo")
WFTSyncButton = CreateFrame("Button", "WFTSyncButton", UIParent)
mm.AlignSync()
local syncPoint, syncOwner, syncAnchor, syncX, syncY = WFTSyncButton:GetPoint()
check(syncPoint == "TOPLEFT" and syncOwner == mm.buttonRow and syncAnchor == "TOPLEFT"
    and syncX == 2 * (mm.gold:GetWidth() + 4) and syncY == 0
    and WFTSyncButton:GetWidth() == mm.gold:GetWidth() and WFTSyncButton.fuiCompact,
    "sync button occupies the third equal cell")
WFTSyncButton = nil
mm.open:Click()
check(mm.drawer:IsShown(), "+3 opens the drawer")
local drawerPoint, drawerRelative, drawerRelativePoint, drawerX, drawerY = mm.drawer:GetPoint()
check(drawerPoint == "TOPRIGHT" and drawerRelative == mm.open and drawerRelativePoint == "TOPLEFT"
    and drawerX == -4 and drawerY == 0, "the addon drawer opens to the left of its button")
local oldChildren = Minimap.GetChildren
local extraButtons = {}
for i = 1, 8 do
    local name = "DrawerTest" .. i
    local b = CreateFrame("Button", name, Minimap)
    b:SetSize(31, 31)
    b.IsObjectType = function(_, kind) return kind == "Button" end
    b.GetName = function() return name end
    b:SetScript("OnClick", function() end)
    extraButtons[i] = b
end
Minimap.GetChildren = function() return unpack(extraButtons) end
mm:Gather()
local cellPoint, _, cellRelative, cellX, cellY = extraButtons[8].fuiDrawerCell:GetPoint()
check(#mm.gathered == 11 and mm.drawer:GetWidth() == 370 and mm.drawer:GetHeight() == 82
    and cellPoint == "TOPRIGHT" and cellRelative == "TOPRIGHT" and cellX == -6 and cellY == -42,
    "drawer wraps its eleventh button onto a new row after ten, growing left")
Minimap.GetChildren = oldChildren
do
    local blank = CreateFrame("Button", "EmptyMinimapPlaceholder", Minimap)
    blank:SetSize(31, 31); blank.IsObjectType = function(_, kind) return kind == "Button" end
    local invisible = CreateFrame("Button", "HiddenMinimapPlaceholder", Minimap)
    invisible:SetSize(31, 31); invisible.IsObjectType = function(_, kind) return kind == "Button" end
    invisible:SetScript("OnClick", function() end); invisible:SetAlpha(0)
    Minimap.GetChildren = function() return blank, invisible end
    local before = #mm.gathered
    mm:Gather()
    check(#mm.gathered == before and blank:GetParent() == Minimap and invisible:GetParent() == Minimap,
        "inert and invisible minimap buttons stay out of the addon drawer")
    Minimap.GetChildren = oldChildren
end
do
    local moved, following = extraButtons[1], extraButtons[2]
    moved:SetParent(UIParent)
    mm:Gather()
    local _, _, _, x, y = following.fuiDrawerCell:GetPoint()
    check(not moved.fuiDrawerCell:IsShown() and following.fuiDrawerCell:IsShown()
        and x == -114 and y == -6 and mm.open.text:GetText() == "+10",
        "the drawer removes an abandoned cell and closes the gap")
    moved:SetParent(mm.drawer)
    moved:Hide()
    mm:Gather()
    check(not moved.fuiDrawerCell:IsShown(), "the drawer hides cells for buttons that become hidden")
    moved:Show()
    mm:Gather()
    check(moved.fuiDrawerCell:IsShown() and mm.open.text:GetText() == "+11",
        "the drawer restores a button when it becomes visible again")
end
local z = Minimap._zoom
Minimap._scripts.OnMouseWheel(Minimap, 1)
check(Minimap._zoom == z + 1, "scroll zooms")

-- action bars
check(math.abs(MainActionBar:GetScale() - 0.8) < 0.001, "the main action bar is 20 percent smaller")
M.fire("PLAYER_ENTERING_WORLD")
check(math.abs(MainActionBar:GetScale() - 0.8) < 0.001, "zone changes do not repeatedly shrink action bars")
ActionButton1:SetSize(45, 45)
MultiBarBottomLeftButton1:SetSize(45, 45)
ActionButton1.GetEffectiveScale = function() return 0.8 end
MultiBarBottomLeftButton1.GetEffectiveScale = function() return M.testReferenceScale or 0.8 end
M.advance(1.1)
check(math.abs(MainActionBar:GetScale() - 0.8) < 0.001, "equal initial sizes do not prematurely finish calibration")
M.testReferenceScale = 0.64
M.advance(2)
check(math.abs(MainActionBar:GetScale() - 0.64) < 0.001, "a larger main bar is matched to the smaller multibar after layout")
M.fire("PLAYER_ENTERING_WORLD"); M.advance(1.1)
check(math.abs(MainActionBar:GetScale() - 0.64) < 0.001, "matching does not shrink the main bar repeatedly")
check(ActionButton1.NormalTexture:GetAlpha() == 0 and ActionButton1.SlotArt:GetAlpha() == 0 and ActionButton1.fuiPanel ~= nil
    and PetActionButton1.fuiPanel ~= nil, "action buttons lose the game's frame and get the dark backing and gold edge")
check(MultiBarBottomLeftButton1.fuiPanel.lines[1]:GetHeight() == 1.5 and MultiBarBottomLeftButton1.fuiPanel.lines[3]:GetWidth() == 1.5,
    "action bar outlines remain visible at the reduced scale")
ActionButton1:UpdateButtonArt()
check(ActionButton1.SlotArt:GetAlpha() == 0, "and stay that way when the game refreshes their art")
check(MainActionBar.BorderArt:GetAlpha() == 0 and MainActionBar.EndCaps:GetAlpha() == 0, "no bar frame, no gryphons")
ActionButton_UpdateRangeIndicator(ActionButton1, true, false)
check(ActionButton1.fuiRange:IsShown(), "out of range: red tint")
ActionButton_UpdateRangeIndicator(ActionButton1, true, true)
check(not ActionButton1.fuiRange:IsShown(), "back in range: gone")

-- tooltips
GameTooltip_SetDefaultAnchor(GameTooltip, UIParent)
local tp = { GameTooltip:GetPoint() }
check(tp[2] == ns.modules.tooltip.anchor, "the default tooltip starts from Forever UI's movable spot")
GameTooltip.GetOwner = function() return ActionButton1 end
ActionButton1._scripts.OnEnter(ActionButton1)
local actionPoint, actionOwner, actionRelative = GameTooltip:GetPoint()
check(actionPoint == "BOTTOMLEFT" and actionOwner == ActionButton1 and actionRelative == "TOPRIGHT",
    "an action button's tooltip appears at its upper-right corner")
ActionButton1:SetTooltip()
local refreshedPoint, refreshedOwner, refreshedRelative = GameTooltip:GetPoint()
check(refreshedPoint == "BOTTOMLEFT" and refreshedOwner == ActionButton1 and refreshedRelative == "TOPRIGHT",
    "tooltip refresh keeps the action button anchor instead of the default position")
GameTooltip.GetOwner = function() return UIParent end
GameTooltip_SetDefaultAnchor(GameTooltip, ActionButton2)
local defaultPoint, defaultOwner, defaultRelative = GameTooltip:GetPoint()
check(defaultPoint == "BOTTOMLEFT" and defaultOwner == ActionButton2 and defaultRelative == "TOPRIGHT",
    "the default anchor uses the hovered action button even before tooltip ownership updates")
GameTooltip.GetOwner = function() return UIParent end

-- game menu button off, frame rate and latency on the minimap
check(MicroMenuContainer:GetAlpha() == 0, "the original game menu button is visually hidden with the old row")
mm:Stats()
check(mm.stats:GetText():find("60 fps", 1, true) and mm.stats:GetText():find("42 ms", 1, true),
    "frame rate and latency on the minimap: " .. tostring(mm.stats:GetText()))
M.ms = 420
mm:Stats()
check(mm.stats:GetText():find("ffd8503c", 1, true), "bad latency goes red")
M.ms = 42
mm.strip._scripts.OnEnter(mm.strip)
check(#(GameTooltip._lines or {}) >= 4, "hovering it shows home and world latency")

-- cast bar
do
    local custom = ns.CustomAuras
    C_UnitAuras = C_UnitAuras or {}
    local oldGet = C_UnitAuras.GetAuraDataByIndex
    C_UnitAuras.GetAuraDataByIndex = function(unit, index, filter)
        if unit == "player" and index == 1 and filter == "HELPFUL" then return { spellId = 444, icon = 44 } end
    end
    check(custom:Save("buff 444 player\ndebuff 555 target"), "custom indicators accept valid spell IDs")
    check(custom.cells[1]:IsShown() and not custom.cells[2]:IsShown(), "custom indicators show only matching effects")
    check(not custom:Save("buff invalid") and #custom:Rules() == 2, "invalid custom indicator input preserves saved rules")
    local oldCooldown = C_Spell.GetSpellCooldown
    C_Spell.GetSpellCooldown = function() return { startTime = GetTime(), duration = 8 } end
    check(custom:Save("cooldown 123") and custom.cells[1]:IsShown()
        and custom.cells[1].timer:GetText() == "8", "custom cooldown indicator shows remaining seconds")
    C_Spell.GetSpellCooldown = oldCooldown
    check(custom:Save(""), "custom indicators can be cleared")
    C_UnitAuras.GetAuraDataByIndex = oldGet
end
check(ns.DungeonQuestTracker == nil and _G.ForeverUIDungeonQuestTracker == nil, "the instance quest tracker is gone")
check(SlashCmdList.FOREVERUI and ns.OpenDungeonJournal == nil, "no Dungeon Journal shortcut function or /fui journal")
local cb = PlayerCastingBarFrame
local castPoint, castRel, castAnchor = cb.fuiCastLabel:GetPoint(1)
local castRight, castRightRel, castRightAnchor = cb.fuiCastLabel:GetPoint(2)
check(castPoint == "LEFT" and castRel == cb.fuiTextHost and castAnchor == "LEFT"
    and castRight == "RIGHT" and castRightRel == cb.fuiTextHost and castRightAnchor == "RIGHT"
    and cb.Text:GetParent() == cb and cb.fuiCastLabel:GetParent() == cb.fuiTextHost and cb.fuiTextHost:GetParent() == UIParent,
    "cast label is centered in an independent overlay while the native text remains in place")
cb.Text:SetText("Skinning")
check(cb.fuiCastLabel:GetText() == "Skinning" and cb.Text:GetAlpha() == 0,
    "native cast and interaction names are mirrored to the visible overlay")
cb:Hide()
check(not cb.fuiTextHost:IsShown(), "the cast text overlay hides with the cast bar")
local raisedLevel
cb.fuiTextHost.SetFrameLevel = function(_, level) raisedLevel = level end
cb.fuiTextHost.SetFrameStrata = function(self, strata) self.fuiTestStrata = strata end
cb:Show()
check(cb.fuiTextHost:IsShown(), "the cast text overlay returns with the cast bar")
check(raisedLevel >= cb:GetFrameLevel() + 10 and cb.fuiTextHost.fuiTestStrata == "FULLSCREEN_DIALOG",
    "interaction text draws above separate cast-bar containers")
cb.casting = true
cb.GetMinMaxValues = function() return 0, 3 end
cb.GetValue = function() return 1.25 end
cb._scripts.OnUpdate(cb, 0.11)
check(cb.fuiTimer:IsShown() and cb.fuiTimer:GetText() == "1.8s", "interaction bar shows time remaining")
cb.casting, cb.channeling = nil, true
cb.GetValue = function() return 0.6 end
cb._scripts.OnUpdate(cb, 0.11)
check(cb.fuiTimer:GetText() == "0.6s", "channeled casts count down from their current value")
cb.channeling = nil
cb._scripts.OnUpdate(cb, 0.11)
check(not cb.fuiTimer:IsShown(), "the timer disappears when no cast is active")
check(cb.Border:GetParent() == ns.hider and cb.Flash:GetParent() == ns.hider and cb.fuiEdge ~= nil,
    "the cast bar loses its frame and glows, gets the gold hairline")
cb.barType = "standard"
cb:UpdateBarFillTexture()
check(cb._fill == ns.FLAT and cb._fillColor[1] == ns.C.gold[1], "a cast fills flat gold")
local progressPoint, progressTexture, progressAnchor = cb.fuiProgressLine:GetPoint(1)
check(progressPoint == "TOPRIGHT" and progressTexture == cb:GetStatusBarTexture() and progressAnchor == "TOPRIGHT"
    and cb.Spark:GetAlpha() == 0, "interaction progress line follows the fill edge across the bar")
cb.GetReverseFill = function() return true end
cb:UpdateBarFillTexture()
progressPoint, progressTexture, progressAnchor = cb.fuiProgressLine:GetPoint(1)
check(progressPoint == "TOPLEFT" and progressTexture == cb:GetStatusBarTexture() and progressAnchor == "TOPLEFT",
    "reversed fills use the other progress edge")
cb.GetReverseFill = nil
cb.barType = "interrupted"
cb:UpdateBarFillTexture()
check(cb._fillColor[1] > 0.7 and cb._fillColor[2] < 0.3, "interrupted goes red")
check(OverlayPlayerCastingBarFrame == nil and PetCastingBarFrame.fuiEdge ~= nil,
    "the pet cast bar is styled even without an overlay cast bar")

-- swing timers
local sw = SwingTimerMainHandFrame
sw:SetSize(220, 16)
sw.GetEffectiveScale = function() return 0.9 end
cb.GetEffectiveScale = function() return 1 end
ns.modules.castbar:MatchSwingSize()
check(math.abs(cb:GetWidth() - 198) < 0.01 and math.abs(cb:GetHeight() - 14.4) < 0.01,
    "player cast and gathering bar matches the main-hand swing timer's on-screen size")
M.combat = true
sw:SetSize(240, 16)
ns.modules.castbar:MatchSwingSize()
check(math.abs(cb:GetWidth() - 198) < 0.01, "cast sizing waits until combat ends")
M.combat = false
M.fire("PLAYER_REGEN_ENABLED")
check(math.abs(cb:GetWidth() - 216) < 0.01, "cast size catches up after combat")
sw.StatusBar:SetSize(220, 10)
sw.StatusBar.GetEffectiveScale = function() return 0.9 end
ns.modules.castbar:MatchSwingSize()
check(math.abs(cb:GetHeight() - 9) < 0.01,
    "cast and gathering bars match the visible swing fill thickness")
check(math.abs(sw:GetScale() - 0.9) < 0.001, "swing timers are 10 percent smaller")
check(sw.Border:GetParent() == ns.hider and sw.fuiPanel ~= nil and sw.StatusBar._fill == ns.FLAT,
    "swing timers: flat bar on the dark panel")
sw:InitializeBarPresentation()
check(sw.StatusBar._fill == ns.FLAT, "and stay flat when the game sets them up again")
check(SwingTimerOffHandFrame.StatusBar._fillColor[1] == ns.C.muted[1], "off hand is the muted colour")
sw.out = true
sw:ApplyRangePresentation()
check(sw.fuiPanel.bg:GetAlpha() < 1, "out of range, the panel dims with the bar")
sw.out = false
sw:ApplyRangePresentation()

-- buffs and debuffs
local buff = BuffFrame.auraFrames[1]
check(buff.fuiEdge ~= nil and #ns.modules.auras.buttons == 3, "buff and debuff icons get the hairline (not the private aura spot)")
check(BuffFrame.auraFrames[2].fuiEdge.fuiPanel.bright,
    "a weapon enchant already active at login gets its bright edge immediately")
check(DebuffFrame.auraFrames[1].DebuffBorder:GetPoint() == "TOPLEFT", "the debuff colour hugs the icon")
buff:UpdateAuraType("TempEnchant")
check(buff.fuiEdge.fuiPanel.bright, "a weapon enchant gets the bright edge")

-- damage meter, which the game loads after us
M.loadMeter()
check(math.abs(DamageMeter:GetScale() - 22 / 28) < 0.001, "the damage meter and its edit-mode parent draw its title row 22 high")
DamageMeter:SetupSessionWindow(1, {})
local w = DamageMeterSessionWindow1
check(w.fuiPanel ~= nil and w.Header:GetAlpha() == 0, "the damage meter window gets the dark panel, no header bar")
check(w.SettingsDropdown.fuiPanel and w.SettingsDropdown.Icon:GetAlpha() == 0 and w.MinimizeButton.fuiPanel
    and w.SessionDropdown.Background:GetAlpha() == 0, "meter controls replace native artwork with themed buttons")
check(w.SessionDropdown.Text:GetAlpha() == 0 and w.SessionDropdown.SessionName:GetAlpha() ~= 0
    and w.SessionDropdown:GetWidth() >= 38, "the segment has room for its icon and session name without the generic ellipsis")
check(w.MinimizeButton:GetWidth() == 20 and w.MinimizeButton:GetHeight() == 20
    and w.SettingsDropdown:GetWidth() == 20 and w.SettingsDropdown:GetHeight() == 20
    and w.SessionDropdown:GetHeight() == 20 and w.DamageMeterTypeDropdown:GetHeight() == 20,
    "meter header controls have matching heights and compact icons")
local _, settingsAnchor, _, settingsGap, settingsY = w.SettingsDropdown:GetPoint()
local _, sessionAnchor, _, sessionGap, sessionY = w.SessionDropdown:GetPoint()
check(settingsAnchor == w.MinimizeButton and settingsGap == -3 and settingsY == 0
    and sessionAnchor == w.fuiReset and sessionGap == -3 and sessionY == 0,
    "meter buttons share a baseline and do not touch")
check(w.fuiReset ~= nil and w.fuiDragHandle ~= nil, "meter has a reset control and a draggable header")
DamageMeter.SetMovable = function(self, movable) self.testMovable = movable end
DamageMeter.StartMoving = function(self)
    assert(self.testMovable, "the game made the meter immovable")
    self.testMoving = true
end
DamageMeter.StopMovingOrSizing = function(self) self.testMoving = false end
DamageMeter.GetLeft = function() return 120 end
DamageMeter.GetTop = function() return 600 end
w.fuiDragHandle:GetScript("OnDragStart")(w.fuiDragHandle)
check(DamageMeter.testMoving, "dragging the meter header moves the edit-mode parent")
w.fuiDragHandle:GetScript("OnDragStop")(w.fuiDragHandle)
check(not DamageMeter.testMoving and ns.db.windowPos.damageMeter.x == 120, "meter drag saves its position")
w.fuiReset:GetScript("OnClick")(w.fuiReset)
check(M.meterResetCount == 1, "reset control resets combat sessions once")
M.instanceKind, M.instanceID = "party", 33
w:SetMinimized(true)
DamageMeter:Hide()
M.fire("PLAYER_ENTERING_WORLD", false, false)
check(M.meterResetCount == 2 and w.testMeterType == nil and w:IsMinimized() and not DamageMeter:IsShown(),
    "entering a dungeon resets the meter and doesn't touch Blizzard's window (that tainted it)")
w:SetMinimized(false)
DamageMeter:Show()
M.fire("ZONE_CHANGED_NEW_AREA")
M.fire("PLAYER_ENTERING_WORLD", false, true)
check(M.meterResetCount == 2, "duplicate zone events and reloads inside do not reset the meter")
M.instanceKind, M.instanceID = nil, nil
M.fire("ZONE_CHANGED_NEW_AREA")
ns.O().meterInstanceReset = false
M.instanceKind, M.instanceID = "raid", 409
w:SetMinimized(true)
M.fire("PLAYER_ENTERING_WORLD", false, false)
check(M.meterResetCount == 2, "automatic reset can be disabled")
M.instanceKind, M.instanceID = nil, nil
M.fire("ZONE_CHANGED_NEW_AREA")
ns.O().meterInstanceReset = true
M.instanceKind, M.instanceID = "party", 33
M.fire("PLAYER_ENTERING_WORLD", false, false)
check(M.meterResetCount == 3, "reset on entry works again once turned back on")
M.instanceKind, M.instanceID = nil, nil
M.fire("ZONE_CHANGED_NEW_AREA")
w:SetMinimized(true)
check(w.fuiPlus:IsShown() and not w.fuiRule:IsShown(), "minimized meter shows its restore icon and compact header")
w:SetMinimized(false)
check(not w.fuiPlus:IsShown() and w.fuiRule:IsShown(), "restoring meter returns its normal header")
local source = w.MinimizeContainer.SourceWindow
check(source.fuiPanel ~= nil and source.Background:GetAlpha() == 0, "the meter's breakdown window gets the matching panel")
local entry = M.meterEntry(w.box)
check(not w.box._acquired or #w.box._acquired == 0, "meter rows are not hooked by the addon")
check(not source.ScrollBox._acquired or #source.ScrollBox._acquired == 0, "breakdown rows are not hooked by the addon")
check(entry.StatusBar._fill ~= ns.FLAT, "native combat rows remain untouched")
do
    ns.db.windowPos.damageMeter = { x = 321, y = 654 }
    M.fire("PLAYER_ENTERING_WORLD", false, true)
    local meterPoint, _, _, meterX, meterY = DamageMeter:GetPoint()
    check(meterPoint == "TOPLEFT" and meterX == 321 and meterY == 654,
        "meter position restores the latest drag rather than the initial position")
end
DamageMeter:SetupSessionWindow(1, DamageMeter.windowDataList[1])
check(math.abs(DamageMeter:GetScale() - 22 / 28) < 0.001, "reopening a meter does not repeatedly shrink it")

-- windows
local cf = CharacterFrame
check(cf.fuiPanel.edge == 1.35 and cf.fuiPanel.alpha == 1 and cf.Background:GetAlpha() == 0 and CharacterModelFrameBackgroundTopLeft:GetAlpha() == 0,
    "character window has a stronger gold edge and no native backdrop art")
check(cf.LeftPaneHost.art:GetAlpha() == 0 and cf.RightPaneHost.StoneBg:GetAlpha() == 0
    and M.characterDivider.art:GetAlpha() == 0 and PaperDollFrame.TopBackgroundStripHost.TopBackgroundStrip:GetAlpha() == 0,
    "Camelot's pane backgrounds, divider and gray header are hidden")
SetPaperDollBackground(CharacterModelScene)
check(CharacterModelScene.BackgroundOverlay:GetAlpha() == 0 and CharacterModelScene:IsShown(),
    "the model background stays hidden when the game refreshes the preview")
check(CharacterFrameTab1.Icon:GetAlpha() == 0 and CharacterFrameTab1.fuiCharacterIcon:GetWidth() == 38,
    "native character tab artwork is hidden and the custom icon is larger")
for i, icon in ipairs({ "character%-minimal", "reputation%-tab", "skills%-tab", "pvp%-tab", "currency%-tab", "statistics%-tab" }) do
    local tab = _G["CharacterFrameTab" .. i]
    check(tab.fuiCharacterIcon and tab.fuiCharacterIcon._texture:find(icon) and tab.Text:GetAlpha() == 0,
        "character tab " .. i .. " has its matching icon")
end
for i, icon in ipairs({ "statistics%-tab", "equipment%-tab", "titles%-tab" }) do
    local tab = _G["PaperDollSidebarTab" .. i]
    check(tab.fuiCharacterIcon and tab.fuiCharacterIcon._texture:find(icon) and tab.Icon:GetAlpha() == 0,
        "character sidebar tab " .. i .. " has its matching icon")
end
check(CharacterHeadSlot.fuiEquipmentEdge and CharacterFinger0Slot.fuiEquipmentEdge
    and CharacterHeadSlot.fuiEquipmentEdge.fuiPanel.noBg, "character gear slots keep their buttons and gain a subtle transparent edge")
check(CharacterHeadSlotFrame:GetParent() == CharacterHeadSlot and CharacterHeadSlot:GetNormalTexture() == CharacterHeadSlot._normal
    and CharacterHeadSlotFrame:GetAlpha() == 0 and CharacterHeadSlot._normal:GetAlpha() == 0
    and CharacterHeadSlot.BorderFrame:GetAlpha() == 0 and CharacterHeadSlot.icon:GetAlpha() == 1
    and CharacterHeadSlot.fuiEquipmentEdge.fuiPanel.edge == 1.15,
    "equipment's native frame is hidden, its item icon remains and its gold edge is visible")
check(CharacterFinger0Slot:GetNormalTexture() == CharacterFinger0SlotFrame and CharacterFinger0SlotFrame:GetAlpha() == 0,
    "a normal texture shared with the decorative slot frame remains owned by its button")
PaperDollItemSlotButton_Update(CharacterHeadSlot)
check(CharacterHeadSlot:GetNormalTexture() == CharacterHeadSlot._normal and CharacterHeadSlot._normal:GetAlpha() == 0,
    "native item updates retain the normal texture and the decorative border remains hidden")
do
    local previous = GetInventoryItemQuality
    local quality = 3
    GetInventoryItemQuality = function(_, slot) if slot == 1 then return quality end end
    PaperDollItemSlotButton_Update(CharacterHeadSlot)
    local glow = CharacterHeadSlot.fuiEquipmentEdge.fuiQualityGlow
    check(glow[1]:IsShown() and glow[1]._gradient.hi.b == ITEM_QUALITY_COLORS[3].b,
        "equipped rare items show the matching bag-style rarity glow")
    quality = 2; PaperDollItemSlotButton_Update(CharacterHeadSlot)
    check(glow[1]:IsShown() and glow[1]._gradient.hi.g == ITEM_QUALITY_COLORS[2].g,
        "equipped rarity glow updates when gear changes")
    quality = nil; PaperDollItemSlotButton_Update(CharacterHeadSlot)
    check(not glow[1]:IsShown() and CharacterHeadSlot.fuiEquipmentEdge.fuiPanel.noBg,
        "empty equipment slots retain their normal gold edge without a rarity glow")
    GetInventoryItemQuality = previous
end
local equipmentEdge = CharacterHeadSlot.fuiEquipmentEdge
cf:Hide(); cf:Show()
check(CharacterHeadSlot.fuiEquipmentEdge == equipmentEdge, "reopening character information does not duplicate equipment edges")
check(cf.fuiPanel ~= nil and cf.NineSlice:GetAlpha() == 0 and cf.PortraitContainer:GetAlpha() == 0
    and cf.Bg:GetParent() == ns.hider, "a window: the game's border, portrait and backdrop go, the dark panel comes")
check(cf.CloseButton._normalAtlas == "RedButton-Exit" and cf.CloseButton._pushedAtlas == "RedButton-exit-pressed",
    "windows use the native red-and-gold close button")
check(cf.Inset.fuiPanel ~= nil and cf.Inset.Bg:GetParent() == ns.hider, "its inset gets a lighter panel")
local t1, t2 = cf.parts.tab1, cf.parts.tab2
check(t1.Left:GetAlpha() == 0 and t1.fuiPanel.bright and not t2.fuiPanel.bright, "tabs go flat; the open one is bright")
PanelTemplates_DeselectTab(t1)
PanelTemplates_SelectTab(t2)
check(t2.fuiPanel.bright and not t1.fuiPanel.bright and t2.fuiTop:IsShown(), "switching tabs moves the bright one")
check(cf.parts.button.fuiPanel ~= nil and cf.parts.button.Left:GetAlpha() == 0, "panel buttons inside go flat")
check(cf.parts.dropdown.fuiPanel ~= nil and cf.parts.dropdown.Background:GetAlpha() == 0, "dropdowns too")
check(cf.parts.scroll.Track.Begin:GetAlpha() == 0, "and scroll bars")
local trainer = M.window("ClassTrainerFrame")
ShowUIPanel(trainer)
check(trainer.fuiPanel ~= nil, "any other standard window the game opens gets the look")
local store = M.window("AccountStoreFrame")
M.loadedAddons.Blizzard_AccountStore = true
M.fire("ADDON_LOADED", "Blizzard_AccountStore")
check(store.fuiPanel ~= nil, "a window in its own addon gets it once that loads (the shop)")
local forbidden = M.window("StoreFrame")
forbidden.IsForbidden = function() return true end
ShowUIPanel(forbidden)
check(forbidden.fuiPanel == nil, "a window the game keeps from addons is left alone")
local sparse = M.window("SparseCloseWindow")
sparse.CloseButton._n = nil
ShowUIPanel(sparse)
check(sparse.CloseButton._normalAtlas == "RedButton-Exit" and sparse.CloseButton._highlightAtlas == "RedButton-Highlight",
    "the red-and-gold close button is applied even when normal art was absent")

-- Layout hooks must be bounded during combat and replaceable afterward.
local protected = CreateFrame("Frame", nil, UIParent)
protected.IsProtected = function() return true end
local placements = 0
ns.Keep(protected, function(f)
    placements = placements + 1
    f:ClearAllPoints()
    f:SetPoint("TOPLEFT", UIParent, "TOPLEFT", 10, -10)
end)
M.combat = true
for i = 1, 30 do protected:SetPoint("CENTER", UIParent, "CENTER", 0, 0) end
check(placements == 1, "protected layout repairs wait until combat ends")
M.combat = false
M.fire("PLAYER_REGEN_ENABLED")
check(placements == 2, "a burst of combat layout updates repairs each frame once")
placements = 0
ns.Keep(protected, function(f)
    placements = placements + 1
    f:ClearAllPoints()
    f:SetPoint("BOTTOMLEFT", UIParent, "BOTTOMLEFT", 20, 20)
end)
check(placements == 1 and protected:GetPoint() == "BOTTOMLEFT",
    "replacing a placement reuses its hook without recursive re-entry")
protected:SetPoint("CENTER", UIParent, "CENTER", 0, 0)
check(placements == 2 and protected:GetPoint() == "BOTTOMLEFT", "future repairs use the replacement placement once")
M.combat = true
ns.WhenSafe(function() error("test deferred failure") end)
M.combat = false
M.fire("PLAYER_REGEN_ENABLED")
check(#ns.errors == 1 and ns.errors[1]:find("after combat", 1, true), "deferred layout failures are visible in /fui errors")
wipe(ns.errors)

-- move mode
EventRegistry.callbacks["EditMode.Enter"]()
check(ns.moving, "opening Edit Mode shows the addon movement handles")
EventRegistry.callbacks["EditMode.Exit"]()
check(not ns.moving, "closing Edit Mode hides the addon movement handles")
EditModeManagerFrame = { IsEditModeActive = function() return true end, IsSnapEnabled = function() return true end,
    Grid = { gridSpacing = 20, IsShown = function() return true end, GetCenter = function() return 100, 100 end,
        GetEffectiveScale = function() return 1 end } }
local sx, sy = ns.SnapToGrid(112, 131, 20, 20)
check(sx == 110 and sy == 130, "Edit Mode snap aligns the nearest edge or center to the visible grid")
EditModeManagerFrame.IsSnapEnabled = function() return false end
sx, sy = ns.SnapToGrid(112, 131, 20, 20)
check(sx == 112 and sy == 131, "disabling Edit Mode snap preserves free positioning")
EditModeManagerFrame = nil
ns.ToggleMoveMode(true)
check(ns.moving, "move mode opens")
local mover = ns.moveBoxes.minimap
mover:SetSize(200, 200) -- mock SetAllPoints does not derive dimensions
local priorPos = { x = 123, y = 456 }
ns.db.pos.minimap = priorPos
mover.GetCenter = function() return nil, nil end
mover._scripts.OnDragStart(mover)
mover._scripts.OnDragStop(mover)
check(ns.db.pos.minimap == priorPos, "an unmeasurable mover cannot start a drag or overwrite its position")
mover.GetCenter = function() return 100, 200 end
mover._scripts.OnDragStart(mover)
local _, follow = ns.modules.minimap.holder:GetPoint()
check(follow == mover and mover:GetWidth() == 200, "the element follows a sized drag handle")
mover.GetCenter = function() return nil, nil end
mover._scripts.OnDragStop(mover)
check(ns.db.pos.minimap == priorPos and not mover.fuiDragging, "missing coordinates after a drag preserve the previous position")
mover.GetCenter = function() return 100, 200 end
mover._scripts.OnDragStart(mover)
mover.GetCenter = function() return 300, 400 end
mover._scripts.OnDragStop(mover)
check(ns.db.pos.minimap.x == 300 and ns.db.pos.minimap.y == 400, "a measurable drag saves its position")
mover.GetCenter = function() return 300, 400 end
mover._scripts.OnDragStart(mover)
M.combat = true
mover:Hide()
check(not mover.fuiDragging, "entering combat cancels a drag safely")
M.combat = false
M.fire("PLAYER_REGEN_ENABLED")
local _, rel = ns.modules.minimap.holder:GetPoint()
check(rel == UIParent and ns.db.pos.minimap.x == 300, "after combat the element returns to its last saved position")
ns.ToggleMoveMode(false)
ns.db.pos.minimap = { x = 300, y = 500 }
ns.ResetPositions()
check(next(ns.db.pos) == nil, "reset clears saved spots")
M.combat = true
ns.ToggleMoveMode(true)
check(not ns.moving, "no move mode in combat")
M.combat = false

-- Edit Mode resizing and remembered windows (2026-11-26)
do
    ns.ToggleMoveMode(true)
    local xpBox, xpBar = ns.moveBoxes.xpbar, ns.modules.xpbar.holder
    local before = xpBar:GetScale()
    xpBox._scripts.OnMouseWheel(xpBox, 1)
    check(ns.db.scale.xpbar and math.abs(ns.db.scale.xpbar - 1.05) < 0.001
        and math.abs(xpBar:GetScale() - before * 1.05) < 0.001, "scrolling over a handle resizes its element and saves it")
    check(ns.db.pos.xpbar ~= nil, "resizing pins the element's center so it grows evenly")
    xpBox._scripts.OnMouseUp(xpBox, "RightButton")
    check(ns.db.scale.xpbar == nil and math.abs(xpBar:GetScale() - before) < 0.001 and ns.db.pos.xpbar == nil,
        "right-click puts both the position and the size back")
    for _ = 1, 40 do xpBox._scripts.OnMouseWheel(xpBox, 1) end
    check(math.abs(ns.db.scale.xpbar - 2) < 0.001, "sizes stop at twice the normal size")
    xpBox._scripts.OnMouseUp(xpBox, "RightButton")

    local microBox = ns.moveBoxes.micro
    local oldMicro = ns.db.opts.microScale
    microBox._scripts.OnMouseWheel(microBox, -1)
    check(math.abs(ns.db.opts.microScale - ((oldMicro or 1) - 0.05)) < 0.001
        and math.abs(ns.modules.micro.strip:GetScale() - ns.db.opts.microScale) < 0.001,
        "the micro menu's handle changes its own Menu scale setting")
    ns.db.opts.microScale = oldMicro
    check(ns.moveBoxes.tooltip.grip == nil, "the tooltip anchor has a position only")

    local tracker = ns.DungeonTracker or (ns.modules.dungeontracker and ns.modules.dungeontracker.T)
    local hiddenFrame = _G.ForeverUIDungeonQuestTracker
    if hiddenFrame then
        hiddenFrame:Hide()
        ns.ToggleMoveMode(false); ns.ToggleMoveMode(true)
        local hb = ns.moveBoxes.dungeonQuestTracker
        check(hb:IsShown() and hb.label:GetText():find("(hidden)", 1, true), "hidden elements still get a handle in Edit Mode")
    end

    -- another addon's frame with its own saving joins Edit Mode
    local ext = CreateFrame("Frame", "ForeverGoldTracker", UIParent)
    ext:SetSize(286, 22); ext:SetMovable(true)
    ext.StartMoving = ext.StartMoving or function() end
    ext.StopMovingOrSizing = ext.StopMovingOrSizing or function() end
    local calls = {}
    ext.fuiExternal = { save = function() calls.save = true end, getScale = function() return calls.scale or 1 end,
        setScale = function(s) calls.scale = s end, reset = function() calls.reset = true end }
    ns.ToggleMoveMode(false); ns.ToggleMoveMode(true)
    local eb = ns.moveBoxes.goldTracker
    check(eb and eb:IsShown(), "the farming tracker gets an Edit Mode handle")
    eb._scripts.OnMouseWheel(eb, 1)
    check(calls.scale and math.abs(calls.scale - 1.05) < 0.001, "its handle resizes it through its own setting")
    eb._scripts.OnDragStart(eb); eb._scripts.OnDragStop(eb)
    check(calls.save, "moving it lets it save its own position")
    eb._scripts.OnMouseUp(eb, "RightButton")
    check(calls.reset, "right-click resets it")
    ns.ToggleMoveMode(false)

    -- a window opens where it was left and at the size it was given
    local win = CreateFrame("Frame", "ForeverUITestWindow", UIParent)
    win:SetSize(300, 200); win:SetPoint("CENTER"); win:SetMovable(true)
    win:SetScript("OnDragStop", function(self) self:StopMovingOrSizing() end)
    ns.RememberWindow(win, "testWindow")
    win.GetLeft = function() return 140 end
    win.GetTop = function() return 620 end
    win._scripts.OnDragStop(win)
    check(ns.db.windowPos.testWindow.x == 140 and ns.db.windowPos.testWindow.y == 620, "dragging a window saves where it was left")
    ns.db.windowScale.testWindow = 1.2
    win:Hide(); win:ClearAllPoints(); win:SetPoint("CENTER"); win:Show()
    local point, _, _, x, y = win:GetPoint()
    check(point == "TOPLEFT" and x == 140 and y == 620 and math.abs(win:GetScale() - 1.2) < 0.001,
        "opening the window again puts it back, at its saved size")
    check(win.fuiGrip ~= nil, "windows have a resize grip")
    ns.db.windowPos.testWindow, ns.db.windowScale.testWindow = nil, nil
    for _, name in ipairs({ "encyclopedia", "instanceGuide", "settings", "trainerGuide" }) do
        ns.db.windowPos[name] = nil
    end
end

-- The wider character page consumes the game's complete stat data, and
-- restores the native scroll view when it cannot fit or the sidebar changes.
do
    local categories = {}
    for i = 1, 4 do
        categories[#categories + 1] = { isHeader = true, name = "Group " .. i }
        categories[#categories + 1] = { name = "Stat A", statIndex = 1 }
        categories[#categories + 1] = { name = "Stat B", statIndex = 2 }
    end
    local layout, count = ns.ArrangeCharacterStats(categories, 140)
    check(count == 2 and layout[1].column == layout[2].column and layout[4].column ~= layout[1].column
        and layout[7].column == layout[1].column and layout[10].column == layout[4].column,
        "stat categories stay together and are balanced across columns")
    local create = CreateFrame
    CreateFrame = function(kind, name, parent, template)
        local f = create(kind, name, parent, template)
        if template == "CharacterStatFrameScrollBoxLabelElementTemplate"
            or template == "CharacterStatFrameScrollBoxIconElementTemplate" then
            f.Background = f:CreateTexture()
            f.Init = function(self, data) self.statData = data end
        end
        return f
    end
    CharacterFrame:SetSize(500, 280); CharacterFrame:Show()
    CharacterFrame.activeSubframe = "PaperDollFrame"
    CharacterFrame.LeftPaneHost:SetWidth(398)
    CharacterFrame.RightPaneHost:SetWidth(233)
    CharacterFrame:UpdateTitle()
    local headingPoint, headingRelative, _, _, headingY = PaperDollLevelInfo:GetPoint()
    check(CharacterFrame._title == "Character" and ns.modules.characterpage.nameLabel:GetText() == "Xeon"
        and headingPoint == "TOP" and headingRelative == CharacterFrame.LeftPaneHost and headingY == -25,
        "character heading shows the page title, name, and lowered level")
    CharacterStatsPaneScrollBox = CreateFrame("Frame", "CharacterStatsPaneScrollBox", CharacterFrame)
    CharacterStatsPaneScrollBox:SetHeight(216)
    CharacterStatsPaneScrollBox.ScrollBox = CreateFrame("Frame", nil, CharacterStatsPaneScrollBox)
    CharacterStatsPaneScrollBox.ScrollBar = CreateFrame("Frame", nil, CharacterStatsPaneScrollBox)
    CharacterStatsPaneScrollBox.UpdateStats = function(self, data) self.elementData = data end
    local data = { { isHeader = true, name = "General" } }
    for i = 1, 18 do data[#data + 1] = { name = "STAT" .. i, statIndex = i, unit = "player" } end
    CharacterStatsPaneScrollBox.elementData = data
    local page = ns.modules.characterpage
    page:HookNativeStats()
    page:Refresh()
    check(page.panel and page.panel:IsShown() and #page.rows == #data and CharacterFrame:GetWidth() > 500,
        "the character page displays all native stats in multiple columns and widens the window")
    check(not page.panel.fuiBackground and page.rows[2].Background:GetAlpha() == 0,
        "stats share the window background without the native gray row artwork")
    check(CharacterStatsPaneScrollBox.ScrollBox:GetAlpha() == 0 and CharacterStatsPaneScrollBox.ScrollBar:GetAlpha() == 0,
        "the native scroll list is hidden after replacement rows are ready")
    local newData = { { isHeader = true, name = "General" }, { name = "UPDATED", statIndex = 1, unit = "player" } }
    -- TacoTip's Item Level and GearScore take the top 50 of the pane and move
    -- the game's list down to 54 (its main.lua, RefreshForeverCharacterStatsFooter)
    do
        local box = CharacterStatsPaneScrollBox.ScrollBox
        local function top(row) local _, _, _, _, y = row:GetPoint(1); return y end
        local real, realCount = box.GetPoint, box.GetNumPoints
        local down = 8
        box.GetNumPoints = function() return 2 end
        box.GetPoint = function(_, i)
            if i == 2 then return "BOTTOMRIGHT", CharacterStatsPaneScrollBox, "BOTTOMRIGHT", -30, 30 end
            return "TOPLEFT", CharacterStatsPaneScrollBox, "TOPLEFT", 10, -down
        end
        page:Refresh()
        check(top(page.rows[1]) == -8, "stats start at the top when nothing sits above them")
        down = 54; page:Refresh()
        local highest = -1000
        for i = 1, #data do if page.rows[i]:IsShown() then highest = math.max(highest, top(page.rows[i])) end end
        check(page.panel:IsShown() and highest == -54, "stats start below another addon's lines, in every column")
        down = 34; page:Refresh()
        check(top(page.rows[1]) == -34, "stats move up when one of those lines is turned off")
        down = 8; page:Refresh()
        check(top(page.rows[1]) == -8, "stats go back to the top when both are off")
        box.GetPoint, box.GetNumPoints = real, realCount
        page:Refresh()
    end
    -- A level 60 paladin's own stats: the room above must not add a column
    do
        local own = {}
        for _, n in ipairs({ 3, 5, 2, 5, 4, 5 }) do
            own[#own + 1] = { isHeader = true, name = "G" }
            for i = 1, n do own[#own + 1] = { name = "S" } end
        end
        local _, before = ns.ArrangeCharacterStats(own, 351)
        local placed, after = ns.ArrangeCharacterStats(own, 351 - 46)
        local bottom, order, last = 0, true, {}
        for _, it in ipairs(placed) do
            bottom = math.max(bottom, it.y + it.height)
            if last[it.column] and it.y < last[it.column] then order = false end
            last[it.column] = it.y
        end
        check(before == 2 and after == 2 and bottom <= 305 and order and #placed == #own,
            "the same stats still fit two columns below those lines")
    end
    CharacterStatsPaneScrollBox:UpdateStats(newData)
    check(page.rows[2].statData == newData[2], "changed character stats refresh immediately when the game updates them")
    CharacterStatsPaneScrollBox:Hide()
    CharacterFrame.activeSubframe = "ReputationFrame"
    CharacterFrame:UpdateTitle()
    check(CharacterFrame._title == "Reputation", "other tabs retain their own title")
    CharacterFrame:UpdateSize()
    page:Refresh()
    check(not page.panel:IsShown() and CharacterStatsPaneScrollBox.ScrollBox:GetAlpha() == 1
        and CharacterFrame:GetWidth() > 500
        and CharacterFrame.LeftPaneHost:GetWidth() + CharacterFrame.RightPaneHost:GetWidth() == CharacterFrame:GetWidth(),
        "other tabs keep the wide window and reserve space for their details")
    CharacterFrame.activeSubframe = "PVPRankFrame"
    CharacterFrame:UpdateSize()
    check(CharacterFrame.LeftPaneHost:GetWidth() + CharacterFrame.RightPaneHost:GetWidth() == CharacterFrame:GetWidth(),
        "PvP details also remain within the window")
    StatisticsFrame = CreateFrame("Frame", "StatisticsFrame", CharacterFrame)
    StatisticsFrame.ScrollBox = CreateFrame("Frame", nil, StatisticsFrame)
    StatisticsFrame.ScrollBox:SetPoint("TOPLEFT", CharacterFrame.LeftPaneHost, "TOPLEFT", 10, -40)
    StatisticsFrame.ScrollBox:SetPoint("BOTTOMRIGHT", CharacterFrame.LeftPaneHost, "BOTTOMRIGHT", -25, 15)
    StatisticsFrame.ScrollBar = CreateFrame("Frame", nil, StatisticsFrame)
    StatisticsFrame.ScrollBar:SetPoint("TOPLEFT", StatisticsFrame.ScrollBox, "TOPRIGHT", 5, -2)
    CharacterFrame.RightPaneToggleButton = CreateFrame("Button", nil, CharacterFrame)
    CharacterFrame.RightPaneToggleButton:SetPoint("TOPRIGHT", CharacterFrame.LeftPaneHost, "TOPRIGHT", -6, -6)
    CharacterFrame.activeSubframe = "StatisticsFrame"
    CharacterFrame:UpdateSize()
    page:Refresh()
    local point, relative, relativePoint, x, y = StatisticsFrame.ScrollBox:GetPoint(2)
    local _, scrollbarRelative = StatisticsFrame.ScrollBar:GetPoint(1)
    check(point == "BOTTOMRIGHT" and relative == CharacterFrame and relativePoint == "BOTTOMRIGHT"
        and x == -25 and y == 15 and scrollbarRelative == StatisticsFrame.ScrollBox,
        "statistics list and its scrollbar extend to the character window edge")
    local _, arrowRelative, _, _, arrowY = CharacterFrame.RightPaneToggleButton:GetPoint(1)
    check(arrowRelative == CharacterFrame and arrowY == -26, "statistics pane arrow aligns with the window edge")
    CharacterFrame.activeSubframe = "PaperDollFrame"
    CharacterFrame:UpdateSize()
    local _, restoredRelative = CharacterFrame.RightPaneToggleButton:GetPoint(1)
    check(restoredRelative == CharacterFrame.LeftPaneHost, "other tabs restore the pane arrow position")
    check(CharacterFrame.LeftPaneHost:GetWidth() == 398 and CharacterFrame:GetWidth() > 500,
        "returning to character restores the equipment pane while preserving the window width")
    CharacterStatsPaneScrollBox:Show(); CharacterStatsPaneScrollBox.elementData = data
    local screenWidth = UIParent:GetWidth(); UIParent:SetWidth(540)
    page:Refresh()
    check(not page.panel:IsShown() and CharacterStatsPaneScrollBox.ScrollBox:GetAlpha() == 1,
        "on a small screen the native scroll list remains usable")
    UIParent:SetWidth(screenWidth)
    page:Refresh()
    check(page.panel:IsShown(), "the wider layout returns when space is available")
    -- Forever protects the character window in combat; our panel never is.
    local combatFrames = { CharacterFrame, CharacterFrame.LeftPaneHost, CharacterStatsPaneScrollBox,
        CharacterStatsPaneScrollBox.ScrollBox, CharacterStatsPaneScrollBox.ScrollBar }
    local blockedCalls = 0
    page.panel.IsProtected = function() return false end
    for _, frame in ipairs(combatFrames) do
        frame.IsProtected = function() return M.characterProtected or false end
        frame.EnableMouse = function(self, on)
            if M.combat and M.characterProtected then blockedCalls = blockedCalls + 1 end
            self.mouseOn = on and true or false
        end
        frame.IsMouseEnabled = function(self) return self.mouseOn ~= false end
    end
    M.combat = true
    M.fire("PLAYER_REGEN_DISABLED")
    M.advance(0.1)
    CharacterFrame:Hide(); CharacterFrame:UpdateSize(); CharacterFrame:Show()
    check(CharacterFrame:GetWidth() > 500 and page.panel:IsShown() and CharacterStatsPaneScrollBox.ScrollBox:GetAlpha() == 0,
        "an unprotected character window stays wide and keeps its stat columns when opened in combat")
    local combatData = { { isHeader = true, name = "General" }, { name = "COMBAT UPDATED", statIndex = 1, unit = "player" } }
    CharacterStatsPaneScrollBox:UpdateStats(combatData)
    check(page.rows[2].statData == combatData[2], "the wide stats update in combat when the frames are unprotected")
    M.characterProtected = true
    local wideWidth = CharacterFrame:GetWidth()
    page:Refresh()
    CharacterFrame:Hide(); page:Refresh(); CharacterFrame:Show()
    page:Refresh()
    check(page.panel:IsShown() and CharacterFrame:GetWidth() == wideWidth
        and CharacterStatsPaneScrollBox.ScrollBox:GetAlpha() == 0 and CharacterStatsPaneScrollBox.ScrollBar:GetAlpha() == 0,
        "a protected character window keeps its stat columns in combat, also when reopened")
    local protectedData = { { isHeader = true, name = "General" }, { name = "PROTECTED UPDATED", statIndex = 1, unit = "player" } }
    CharacterStatsPaneScrollBox:UpdateStats(protectedData)
    check(page.rows[2].statData == protectedData[2], "the columns keep updating while the window is protected")
    CharacterFrame:Hide(); page:Refresh()
    check(not page.panel:IsShown() and CharacterStatsPaneScrollBox.ScrollBox:GetAlpha() == 1,
        "closing it in combat shows the native list again")
    CharacterFrame:SetWidth(500); CharacterFrame:Show()
    CharacterStatsPaneScrollBox.elementData = data
    CharacterFrame:UpdateSize(); page:Refresh()
    check(CharacterFrame:GetWidth() == 500 and not page.panel:IsShown()
        and CharacterStatsPaneScrollBox.ScrollBox:GetAlpha() == 1,
        "opening a narrow character window in combat does not draw stats outside it")
    check(blockedCalls == 0, "nothing calls EnableMouse on the protected native list in combat")
    local realPanelProtected = page.panel.IsProtected
    page.panel.IsProtected = function() return true end
    CharacterFrame:SetWidth(wideWidth); page:Refresh()
    check(not page.panel:IsShown(), "if our panel itself were protected, the native list is used")
    page.panel.IsProtected = realPanelProtected
    M.combat = false
    M.characterProtected = false
    CharacterStatsPaneScrollBox.elementData = data
    M.fire("PLAYER_REGEN_ENABLED")
    check(CharacterFrame:GetWidth() > 500 and page.panel:IsShown() and CharacterStatsPaneScrollBox.ScrollBox:GetAlpha() == 0
        and not CharacterStatsPaneScrollBox.ScrollBox:IsMouseEnabled(),
        "leaving combat restores the full width and multi-column statistics")
    M.combat = true
    M.characterProtected = true
    CharacterStatsPaneScrollBox:Hide()
    page:Refresh()
    check(CharacterFrame:GetWidth() > 500, "the protected character layout is not resized during combat")
    M.combat = false
    M.characterProtected = false
    page:Refresh()
    check(CharacterFrame:GetWidth() > 500 and CharacterStatsPaneScrollBox.ScrollBox:GetAlpha() == 1,
        "the native layout is restored after combat")
    CreateFrame = create
end

-- A late-loaded Camelot profession window keeps functional art while replacing
-- its specific parchment background and side-tab backdrop.
do
    local f = M.window("ProfessionsFrame")
    f.GetName = function() return "ProfessionsFrame" end
    f.StartMoving = function(self) self._moving = true end
    f.StopMovingOrSizing = function(self) self._moving = false end
    f.CraftingPage = CreateFrame("Frame", nil, f)
    local parchment, icon = f.CraftingPage:CreateTexture(), f.CraftingPage:CreateTexture()
    parchment.GetAtlas = function() return "Profession-Background-Template2" end
    icon.GetAtlas = function() return "some-recipe-icon" end
    f.CraftingPage.GetRegions = function() return parchment, icon end
    f.CraftingPage.SchematicForm = CreateFrame("Frame", nil, f.CraftingPage)
    local form = f.CraftingPage.SchematicForm
    form.Reagents = CreateFrame("Frame", nil, form)
    form.GetBottom = function() return 0 end
    form.Reagents.GetBottom = function() return 180 end
    form.Background, form.MinimalBackground = form:CreateTexture(), form:CreateTexture()
    form.NineSlice = CreateFrame("Frame", nil, form)
    form.recipeIcon = form:CreateTexture()
    local copper = form:CreateTexture()
    copper.GetAtlas = function() return "common-insideframe" end
    form.GetRegions = function() return copper, form.recipeIcon end
    f.CraftingPage.RecipeList = CreateFrame("Frame", nil, f.CraftingPage)
    f.CraftingPage.RecipeList.ScrollBox = CreateFrame("Frame", nil, f.CraftingPage.RecipeList)
    f.CraftingPage.RecipeList.Background = f.CraftingPage.RecipeList:CreateTexture()
    f.CraftingPage.RecipeList.BackgroundNineSlice = CreateFrame("Frame", nil, f.CraftingPage.RecipeList)
    f.CraftingPage.Refresh = function() form.Background:SetAlpha(1); form.MinimalBackground:SetAlpha(1) end
    f.BookPage = CreateFrame("Frame", nil, f)
    f.BookPage.ProfessionsContentFrame = CreateFrame("Frame", nil, f.BookPage)
    local cards = f.BookPage.ProfessionsContentFrame
    cards.PrimaryProfession1 = CreateFrame("Frame", nil, cards)
    cards.PrimaryProfession1.Background = cards.PrimaryProfession1:CreateTexture()
    cards.PrimaryProfession1.skillIcon = cards.PrimaryProfession1:CreateTexture()
    cards.PrimaryProfession2 = CreateFrame("Frame", nil, cards)
    cards.PrimaryProfession2.Background = cards.PrimaryProfession2:CreateTexture()
    cards.SecondaryProfession1 = CreateFrame("Frame", nil, cards)
    cards.SecondaryProfession1.Background = cards.SecondaryProfession1:CreateTexture()
    cards.SecondaryProfession2 = CreateFrame("Frame", nil, cards)
    cards.SecondaryProfession3 = CreateFrame("Frame", nil, cards)
    local rank = CreateFrame("Frame", nil, cards.SecondaryProfession1)
    rank:SetWidth(100)
    rank.Rank = CreateFrame("Frame", nil, rank)
    rank.Rank.Text = rank.Rank:CreateFontString()
    rank.Background, rank.Border, rank.Fill, rank.Flare = rank:CreateTexture(), rank:CreateTexture(), rank:CreateTexture(), rank:CreateTexture()
    rank.ratio = 63 / 75
    rank.Update = function(self, info) self.ratio = info.skillLevel / info.maxSkillLevel end
    cards.SecondaryProfession1.StatusBar, cards.SecondaryProfession1.skillLine = rank, 393
    f.BookPage.FormatProfession = function(_, card) card.Background:SetAlpha(1) end
    form.GetRecipeInfo = function() return { recipeID = 42 } end
    local originalGold = ForeverGold
    ForeverGold = {
        Char = function() return { bags = { [200] = 1 }, recipes = { Smithing = { [42] = { o = 100, y = 1, r = { { 200, 2 } } } } } } end,
        EvalRecipe = function(rec) return { cost = 100, price = 200, profit = 90, parts = { { id = 200, qty = 2, each = 50, src = "ah" } } } end,
        ItemName = function(id) return "Bronze Bar" end,
        Money = function(v) return tostring(v) .. "c" end,
        Profit = function(v) return "+" .. tostring(v) .. "c" end,
        R = function() return { lastScan = 1 } end,
        Ago = function() return "5m ago" end,
    }
    local tab = CreateFrame("Frame", nil, f)
    tab.Background, tab.Icon, tab.SelectedTexture = tab:CreateTexture(), tab:CreateTexture(), tab:CreateTexture()
    f.Professions1Tab = tab
    M.fire("ADDON_LOADED", "Blizzard_Professions")
    f.TitleContainer._scripts.OnMouseDown(f.TitleContainer, "LeftButton")
    check(f._moving, "profession window begins moving from its title")
    f.TitleContainer._scripts.OnMouseUp(f.TitleContainer, "LeftButton")
    check(not f._moving and ns.db.windowPos.ProfessionsFrame.x == 900 and ns.db.windowPos.ProfessionsFrame.y == 700,
        "profession window saves the dragged position")
    f:Hide(); f:Show()
    local windowPoint, _, _, windowX, windowY = f:GetPoint()
    check(windowPoint == "TOPLEFT" and windowX == 900 and windowY == 700, "profession window restores its position on reopen")
    f.ofaMovable = true; OneForAllDB.qol.moveWindows = true
    f.TitleContainer._scripts.OnMouseDown(f.TitleContainer, "LeftButton")
    check(not f._moving, "OneForAll retains control when its window mover is enabled")
    f.ofaMovable = nil; OneForAllDB.qol.moveWindows = false
    M.combat = true
    f.TitleContainer._scripts.OnMouseDown(f.TitleContainer, "LeftButton")
    check(not f._moving, "window dragging does not start during combat")
    M.combat = false
    check(parchment:GetAlpha() == 0 and icon:GetAlpha() == 1,
        "profession parchment is removed without hiding recipe art")
    check(not tab.fuiPanel and tab.Background:GetAlpha() == 1 and tab.Icon:GetAlpha() == 1,
        "profession tabs retain their shaped native artwork without rectangular borders")
    tab:SetChecked(true)
    check(tab.SelectedTexture:GetAlpha() == 1,
        "the selected profession tab retains its native shaped highlight")
    check(f.CraftingPage.RecipeList.fuiPanel and form.fuiPanel and cards.PrimaryProfession1.fuiPanel,
        "crafting sections and overview cards get the gold panel theme")
    check(cards.PrimaryProfession1.fuiPanel.edge == 0 and cards.fuiProfessionDividers.primary
        and cards.fuiProfessionDividers.secondary and cards.fuiProfessionDividers.secondary2
        and cards.fuiProfessionDividers.secondary3, "profession cards share single aligned separators")
    check(f.CraftingPage.fuiEstimate and f.CraftingPage.fuiEstimate.cost.value:GetText():find("100c", 1, true)
        and f.CraftingPage.fuiEstimate.profit.value:GetText():find("+90c", 1, true)
        and f.CraftingPage.fuiEstimate.age:GetText():find("5m ago", 1, true),
        "profession estimate uses Forever Gold's cost, profit and scan age")
    local _, ageRight = f.CraftingPage.fuiEstimate.age:GetPoint(2)
    local valueRight = f.CraftingPage.fuiEstimate.profit.value:GetPoint(2)
    check(ageRight == f.CraftingPage.fuiEstimate and valueRight == "BOTTOMRIGHT",
        "estimate labels and values are constrained to their containers")
    check(rank.fuiRankFill and math.abs(rank.fuiRankFill:GetWidth() - 98 * 63 / 75) < 0.01
        and rank.Background:GetAlpha() == 0 and rank.Fill:GetAlpha() == 0,
        "skinning keeps its real progress in a flat themed skill bar")
    local labelPoint, labelAnchor, labelRelative, labelX, labelY = rank.Rank.Text:GetPoint()
    check(labelPoint == "CENTER" and labelAnchor == rank and labelRelative == "CENTER" and labelX == 0 and labelY == 0,
        "profession rank text is centered on the new bar")
    rank:Update({ professionID = 393, skillLevel = 75, maxSkillLevel = 75 })
    check(math.abs(rank.fuiRankFill:GetWidth() - 98) < 0.01, "profession progress refreshes when the rank changes")
    local craftCost = f.CraftingPage.fuiCraftCost
    local costPoint, costAnchor, costRelative = craftCost:GetPoint()
    local estimatePoint, estimateAnchor, estimateRelative = f.CraftingPage.fuiEstimate:GetPoint()
    local _, sideAnchor = craftCost:GetPoint(2)
    check(craftCost:GetParent() == form and costPoint == "TOP" and costAnchor == form.Reagents
        and costRelative == "BOTTOM" and sideAnchor == form.Reagents and estimatePoint == "TOP"
        and estimateAnchor == craftCost and estimateRelative == "BOTTOM",
        "crafting cost sits below the reagents, the estimate below it, outside the recipe list")
    -- Auctionator's "To Craft / Profit" lines sit under the reagents too.
    local atr = CreateFrame("Frame", "AuctionatorCraftingInfoProfessionsFrame", form)
    atr.ShowIfRelevant = function(self) self:Show() end
    atr:Hide()
    f.CraftingPage:Refresh()
    atr:ShowIfRelevant()
    local _, aboveCost = craftCost:GetPoint()
    local _, widthFrom = craftCost:GetPoint(2)
    check(aboveCost == atr and widthFrom == form.Reagents,
        "with Auctionator's crafting lines shown, the cost box moves below them")
    atr:Hide()
    local _, backTo = craftCost:GetPoint()
    check(backTo == form.Reagents, "and moves back up when Auctionator hides them")
    _G.AuctionatorCraftingInfoProfessionsFrame = nil
    check(craftCost.total.value:GetText() == "100c" and craftCost.have.value:GetText() == "50c"
        and craftCost.buy.value:GetText() == "50c",
        "crafting cost: per craft, what's in your bags and what's left to buy")
    craftCost._scripts.OnEnter(craftCost)
    check(craftCost.data.lines[1][1] == "2 x Bronze Bar" and craftCost.data.lines[1][2]:find("auction", 1, true),
        "hovering the crafting cost lists each reagent's price and source")
    craftCost._scripts.OnLeave(craftCost)
    ForeverGold.EvalRecipe = function() return { cost = 100, bop = true } end
    f.CraftingPage:Refresh()
    check(f.CraftingPage.fuiEstimate.profit.value:GetText():find("Not sellable", 1, true),
        "bound items are not advertised as auction profit")
    ForeverGold.EvalRecipe = function() return { cost = nil, price = nil } end
    f.CraftingPage:Refresh()
    check(f.CraftingPage.fuiEstimate.cost.value:GetText():find("unknown", 1, true)
        and f.CraftingPage.fuiEstimate.profit.value:GetText():find("unknown", 1, true),
        "missing prices are not treated as zero")
    ForeverGold = nil
    f.CraftingPage:Refresh()
    check(f.CraftingPage.fuiEstimate.status:GetText() == "Forever Gold prices unavailable",
        "crafting stays usable without Forever Gold")
    ForeverGold = originalGold
    check(form.Background:GetAlpha() == 0 and form.MinimalBackground:GetAlpha() == 0
        and form.NineSlice:GetAlpha() == 0 and form.recipeIcon:GetAlpha() == 1
        and copper:GetAlpha() == 0 and f.CraftingPage.RecipeList.Background:GetAlpha() == 0
        and f.CraftingPage.RecipeList.BackgroundNineSlice:GetAlpha() == 0,
        "profession-specific schematic and list backgrounds are removed without hiding recipe icons")
    check(cards.PrimaryProfession1.Background:GetAlpha() == 0 and cards.SecondaryProfession1.Background:GetAlpha() == 0
        and cards.PrimaryProfession1.skillIcon:GetAlpha() == 1, "Camelot overview cards lose their backgrounds and keep their icons")
    f.BookPage:FormatProfession(cards.PrimaryProfession1)
    check(cards.PrimaryProfession1.Background:GetAlpha() == 0, "updating a profession does not restore its card background")
    f.CraftingPage:Refresh()
    check(form.Background:GetAlpha() == 0 and form.MinimalBackground:GetAlpha() == 0,
        "profession backgrounds remain hidden after switching or minimizing the view")
    f:Hide(); parchment:SetAlpha(1); f:Show()
    check(parchment:GetAlpha() == 0, "profession styling is reapplied when the window opens")
end

-- Legacy's artwork can be replaced without touching its interactive tree.
do
    local f = M.window("LegacySystemFrame")
    f.RewardTrackPage = CreateFrame("Frame", nil, f)
    f.RewardTrackPage.Background = f.RewardTrackPage:CreateTexture()
    f.RewardTrackPage.Icon = f.RewardTrackPage:CreateTexture()
    f.RewardTrackPage.Points = f.RewardTrackPage:CreateFontString()
    f.TitleContainer = CreateFrame("Frame", nil, f)
    f.TitleContainer.TitleText = f.TitleContainer:CreateFontString()
    local reward = CreateFrame("Frame", nil, f.RewardTrackPage)
    reward.RewardCardBG, reward.IconBorder, reward.LevelSquare = reward:CreateTexture(), reward:CreateTexture(), reward:CreateTexture()
    reward.Icon, reward.Level = reward:CreateTexture(), reward:CreateFontString()
    reward.ApplyAlpha = function(self) self.RewardCardBG:SetAlpha(1) end
    reward.Refresh = function() end
    local track = CreateFrame("Frame", nil, f.RewardTrackPage)
    track.GetElements = function() return { reward } end
    local nativeFrame = CreateFrame("Frame", nil, track)
    local nativeCardArt = nativeFrame:CreateTexture()
    nativeCardArt.GetAtlas = function() return "Legacy-Rewards-Tracker-Cards-Disable" end
    nativeFrame.GetRegions = function() return nativeCardArt end
    track.GetChildren = function() return nativeFrame end
    f.RewardTrackPage.LegacyRewardProgressFrame = track
    f.ChallengesPage = CreateFrame("Frame", nil, f)
    f.ChallengesPage.Background = f.ChallengesPage:CreateTexture()
    f.ChallengesPage.LegacyChallengePointSummary = CreateFrame("Frame", nil, f.ChallengesPage)
    local challengeShield = CreateFrame("Frame", nil, f.ChallengesPage.LegacyChallengePointSummary)
    challengeShield.Icon = challengeShield:CreateTexture(); challengeShield.Points = challengeShield:CreateFontString()
    challengeShield.Icon:SetSize(46, 66)
    f.ChallengesPage.LegacyChallengePointSummary.Shield = challengeShield
    local challengeCard = CreateFrame("Frame", nil, f.ChallengesPage)
    challengeCard.Shield = CreateFrame("Frame", nil, challengeCard)
    challengeCard.Shield.Icon = challengeCard.Shield:CreateTexture()
    challengeCard.Shield.Icon:SetSize(35, 51)
    challengeCard.Shield.Points = challengeCard.Shield:CreateFontString()
    f.ChallengesPage.DetailPane = CreateFrame("Frame", nil, f.ChallengesPage)
    f.ChallengesPage.DetailPane.ScrollBox = { ForEachFrame = function(_, fn) fn(challengeCard) end }
    f.Tabs = {}
    for i = 1, 3 do
        local tab = CreateFrame("Frame", nil, f)
        tab.Background, tab.Icon, tab.SelectedTexture = tab:CreateTexture(), tab:CreateTexture(), tab:CreateTexture()
        f.Tabs[i] = tab
    end
    f.currentPage = 1
    f.TreePage = CreateFrame("Frame", nil, f)
    f.TreePage.Background = f.TreePage:CreateTexture()
    f.TreePage.LegacyTreePointSummary = CreateFrame("Frame", nil, f.TreePage)
    local treeShield = CreateFrame("Frame", nil, f.TreePage.LegacyTreePointSummary)
    treeShield.Icon = treeShield:CreateTexture(); treeShield.Points = treeShield:CreateFontString()
    treeShield.Icon:SetSize(35, 51)
    f.TreePage.LegacyTreePointSummary.Shield = treeShield
    local tree = CreateFrame("Frame", nil, f.TreePage)
    f.TreePage.LegacyTreeTraitPanel = tree
    tree.ApplyButton = CreateFrame("Button", nil, tree)
    tree.ApplyButton.YellowGlow = CreateFrame("Frame", nil, tree.ApplyButton)
    for _, key in ipairs({ "Left", "Middle", "Right" }) do tree.ApplyButton.YellowGlow[key] = tree.ApplyButton.YellowGlow:CreateTexture() end
    tree.Background = tree:CreateTexture()
    tree.ButtonsParent = CreateFrame("Frame", nil, tree)
    local node = CreateFrame("Button", nil, tree.ButtonsParent)
    node.Icon = node:CreateTexture()
    local rankGlow = node:CreateTexture()
    rankGlow.GetAtlas = function() return "Talents-Square-Box-c60" end
    rankGlow.IsObjectType = function(_, kind) return kind == "Texture" end
    node.GetRegions = function() return node.Icon, rankGlow end
    local rankText = node:CreateFontString()
    tree.EnumerateAllTalentButtons = function() local nodes = { node }; return function() return table.remove(nodes) end end
    tree.RegisterCallback = function(self, event, fn, owner) self._legacyCallback = function(button) fn(owner, button) end end
    M.fire("ADDON_LOADED", "Blizzard_LegacySystem")
    check(f.TreePage.Background:GetAlpha() == 0 and tree.Background:GetAlpha() == 0,
        "legacy window hides its page and tree background art")
    check(tree.ApplyButton.YellowGlow.Middle:GetAlpha() == 0 and tree.ApplyButton.YellowGlow.Left:GetAlpha() == 0,
        "the legacy apply button has no native glow line")
    check(node:GetAlpha() == 1 and node.Icon:GetAlpha() == 1 and tree.ButtonsParent:GetAlpha() == 1,
        "legacy tree nodes remain visible and interactive")
    check(rankGlow:GetAlpha() == 0 and rankText:GetAlpha() == 1, "legacy rank backing is hidden without hiding its text")
    rankGlow:SetAlpha(1); tree._legacyCallback(node)
    check(rankGlow:GetAlpha() == 0, "recycled legacy nodes lose the rank backing")
    check(f.RewardTrackPage.Background:GetAlpha() == 0 and f.ChallengesPage.Background:GetAlpha() == 0
        and f.Tabs[1].Background:GetAlpha() == 0 and f.Tabs[1].Icon:GetAlpha() == 0
        and f.Tabs[1].fuiLegacyIcon ~= nil, "legacy reward and challenge pages and side tabs use the new theme")
    reward:ApplyAlpha()
    check(reward.RewardCardBG:GetAlpha() == 0 and reward.fuiLegacyIconEdge ~= nil,
        "reward card restores the themed icon border and hides the old hover art after alpha updates")
    reward.RewardCardBG:SetAlpha(1)
    check(reward.RewardCardBG:GetAlpha() == 0 and reward.fuiLegacyPanelInset,
        "native reward hover artwork stays hidden and adjacent panels have inset borders")
    reward.RewardCardBG:Show()
    check(not reward.RewardCardBG:IsShown(), "the old reward card artwork stays hidden if the game shows it again")
    check(not nativeCardArt:IsShown() and nativeCardArt:GetAlpha() == 0,
        "Camelot reward-card atlas is removed from pooled track descendants")
    local _, challengeAnchor = challengeShield.Points:GetPoint()
    local _, treeAnchor = treeShield.Points:GetPoint()
    check(challengeAnchor == challengeShield.Icon and treeAnchor == treeShield.Icon,
        "legacy challenge and tree point emblems have their number centered on the icon")
    local _, _, _, pointX, pointY = challengeShield.Points:GetPoint()
    check(pointX == 0 and math.abs(pointY + 66 * 0.04) < 0.01,
        "legacy shield number offsets scale with the emblem height")
    challengeShield.Points:ClearAllPoints()
    challengeShield.Points:SetPoint("LEFT", challengeShield, "LEFT", 7, 0)
    local movedPoint, movedTo, _, movedX = challengeShield.Points:GetPoint()
    check(movedPoint == "CENTER" and movedTo == challengeShield.Icon and movedX == 0,
        "if the game moves the shield number, it goes back to the middle")
    local _, _, _, _, smallY = treeShield.Points:GetPoint()
    check(math.abs(smallY + 51 * 0.04) < 0.01, "smaller legacy shields use a proportional number offset")
    local _, _, _, cardX = challengeCard.Shield.Points:GetPoint()
    check(cardX == -1.5, "yellow reward numbers have their own horizontal alignment")
    local _, pointsAnchor, _, pointsX = f.RewardTrackPage.Points:GetPoint()
    check(pointsX == 0, "the big Legacy Points number has no sideways shift")
    local _, titleAnchor = f.TitleContainer.TitleText:GetPoint()
    local _, levelAnchor, _, _, levelY = reward.Level:GetPoint()
    check(pointsAnchor == f.RewardTrackPage.Icon and titleAnchor == f and levelAnchor == reward and levelY == -8,
        "legacy heading, point count and reward levels are aligned to their containers")
    tree.Background:SetAlpha(1)
    f.TreePage:Hide(); f.TreePage:Show()
    check(tree.Background:GetAlpha() == 0, "legacy background styling returns after page changes")
end

-- Camelot spellbook: pooled rows and page art are refreshed on page changes.
do
    local f = M.window("PlayerSpellsFrame")
    local book = CreateFrame("Frame", nil, f)
    f.SpellBookFrame = book
    for _, key in ipairs({ "TopBar", "BookBGHalved", "BookBGLeft", "BookBGRight", "BookCornerFlipbook", "Bookmark" }) do
        book[key] = book:CreateTexture()
    end
    local row = CreateFrame("Frame", nil, book)
    row.Backplate = row:CreateTexture()
    row.TextContainer = CreateFrame("Frame", nil, row)
    row.TextContainer.Name = row.TextContainer:CreateFontString()
    row.TextContainer.Name.SetTextColor = function(self, r, g, b) self._rgb = { r, g, b } end
    row.TextContainer.SubName = row.TextContainer:CreateFontString()
    row.TextContainer.RequiredLevel = row.TextContainer:CreateFontString()
    row.Button = CreateFrame("Button", nil, row)
    row.Button.Icon = row.Button:CreateTexture()
    row.Button.Border = row.Button:CreateTexture()
    row.Button.BorderShadow = row.Button:CreateTexture()
    row.Button.BorderSheen = row.Button:CreateTexture()
    row.ApplyBorderArt = function() row.Button.Border:SetAlpha(1) end
    row.Button:SetScript("OnClick", function() M.spellClicked = true end)
    local header = CreateFrame("Frame", nil, book)
    header.Text = header:CreateFontString()
    header.Border, header.Backplate = header:CreateTexture(), header:CreateTexture()
    local view = CreateFrame("Frame", nil, book)
    view.GetChildren = function() return row, header end
    book.PagedSpellsFrame = { ViewFrames = { view } }
    local category = CreateFrame("Button", nil, book)
    category.Icon = category:CreateTexture()
    category.Icon:SetSize(38, 38)
    for _, key in ipairs({ "Left", "Middle", "Right", "LeftActive", "MiddleActive", "RightActive" }) do category[key] = category:CreateTexture() end
    category.SquareBackground = category:CreateTexture()
    category.SquareBackgroundActive = category:CreateTexture()
    category.SquareBackgroundActiveGlow = category:CreateTexture()
    category.SetTabSelected = function(self, selected) self.isSelected = selected end
    book.CategoryTabSystem = { tabs = { category } }
    book.GetTop = function() return 800 end
    book.SettingsDropdown = CreateFrame("Button", nil, book)
    book.SettingsDropdown:SetSize(20, 20)
    book.SettingsDropdown:SetPoint("TOPRIGHT", book, "TOPRIGHT", -30, -27)
    book.SettingsDropdown.GetNumPoints = function(self) return #(self._points or {}) end
    book.SearchBox = CreateFrame("EditBox", nil, book)
    book.SearchBox:SetSize(300, 30)
    book.SearchBox.GetRight = function() return 600 end
    book.SearchBox.GetTextInsets = function() return 14, 18, 0, 0 end
    book.SearchBox.SetTextInsets = function(self, ...) self._insets = { ... } end
    book.SearchBox.searchIcon = book.SearchBox:CreateTexture()
    book.SearchBox.Instructions = book.SearchBox:CreateFontString()
    book.UpdateAttic = function(self)
        self.SettingsDropdown:ClearAllPoints()
        self.SettingsDropdown:SetPoint("TOPRIGHT", self, "TOPRIGHT", -30, -27)
    end
    book.ResizeSearchBox = function(self) self.SearchBox:SetWidth(300) end
    book.ForEachDisplayedSpell = function(_, fn) fn(row) end
    local talents = CreateFrame("Frame", nil, f)
    f.TalentsFrame = talents
    talents.ApplyButton = CreateFrame("Button", nil, talents)
    talents.ApplyButton.YellowGlow = CreateFrame("Frame", nil, talents.ApplyButton)
    for _, key in ipairs({ "Left", "Middle", "Right" }) do talents.ApplyButton.YellowGlow[key] = talents.ApplyButton.YellowGlow:CreateTexture() end
    table.insert(f._kids, talents)
    talents.GetChildren = function() return talents.ApplyButton end
    talents.ApplyButton.GetChildren = function(self) return self.YellowGlow end
    for _, key in ipairs({ "Background", "ClassBackground", "OverlayBackgroundRight", "Clouds1", "BackgroundBorder", "DividerVerticalLeft", "DividerVerticalRight" }) do
        talents[key] = talents:CreateTexture()
    end
    local backgroundAnim = { SetPlaying = function(self, playing) self.playing = playing end }
    local commitAnim = { playing = true }
    talents.backgroundAnims, talents.commitFlashAnims = { backgroundAnim }, { commitAnim }
    talents.SetBackgroundAnimationsPlaying = function(self, playing)
        for _, animation in ipairs(self.backgroundAnims) do animation:SetPlaying(playing) end
        self.Clouds1:SetAlpha(1)
    end
    talents.ClassCurrencyDisplay = CreateFrame("Frame", nil, talents)
    talents.ClassCurrencyDisplay.Border = talents.ClassCurrencyDisplay:CreateTexture()
    talents.ClassCurrencyDisplay.CurrentAmountContainer = CreateFrame("Frame", nil, talents.ClassCurrencyDisplay)
    talents.ClassCurrencyDisplay.CurrentAmountContainer.CurrencyAmount = talents.ClassCurrencyDisplay.CurrentAmountContainer:CreateFontString()
    talents.ClassCurrencyDisplay:SetPoint("BOTTOMLEFT", talents, "BOTTOMLEFT", 20, 30)
    talents.ClassCurrencyDisplay.CurrentAmountContainer.CurrencyAmount.GetFont = function() return "font", 25 end
    local talentNode = CreateFrame("Button", nil, talents)
    talentNode.Icon = talentNode:CreateTexture()
    talentNode:SetScript("OnClick", function() M.talentClicked = true end)
    local treeHeader = CreateFrame("Frame", nil, talents)
    treeHeader.Icon = treeHeader:CreateTexture()
    treeHeader.MainRing, treeHeader.TextBackground, treeHeader.Divider = treeHeader:CreateTexture(), treeHeader:CreateTexture(), treeHeader:CreateTexture()
    treeHeader.Name, treeHeader.Text = treeHeader:CreateFontString(), treeHeader:CreateFontString()
    treeHeader.Text:SetText("19")
    talents.treeHeaders = { treeHeader }
    local talentTab = CreateFrame("Button", nil, talents)
    talentTab.Text = talentTab:CreateFontString()
    for _, key in ipairs({ "Left", "Middle", "Right", "LeftActive", "MiddleActive", "RightActive" }) do talentTab[key] = talentTab:CreateTexture() end
    talentTab.SetTabSelected = function(self) self.Text:ClearAllPoints(); self.Text:SetPoint("CENTER", self, "CENTER", 0, -4) end
    talents.TabSystem = { tabs = { talentTab } }
    talents.RefreshTreeHeaders = function() treeHeader.MainRing:SetAlpha(1) end
    M.fire("ADDON_LOADED", "Blizzard_PlayerSpells")
    check(talents.ApplyButton.YellowGlow.Middle:GetAlpha() == 0, "the talent apply button has no native glow line")
    check(not talents.ApplyButton.YellowGlow.fuiPanel and talents.ApplyButton.YellowGlow:GetAlpha() == 0,
        "the one-pixel native glow is not mistaken for a themed button")
    check(book.BookBGLeft:GetAlpha() == 0 and book.BookBGRight:GetAlpha() == 0
        and book.BookBGHalved:GetAlpha() == 0 and f.fuiPanel and not book.fuiPanel,
        "spellbook page art is replaced by the shared theme")
    check(row.Backplate:GetAlpha() == 0 and row.TextContainer.Name._rgb[1] == ns.C.text[1]
        and header.fuiSpellRule and header.Backplate:GetAlpha() == 0,
        "spell rows and headings remain readable on the dark page")
    check(row.Button.Border:GetAlpha() == 0 and row.Button.BorderShadow:GetAlpha() == 0
        and row.Button.fuiSpellIconEdge and category.SquareBackground:GetAlpha() == 0
        and category.fuiSpellTabEdge, "spell and category icons use gold edges instead of copper artwork")
    category:SetTabSelected(true)
    check(category.fuiSpellTabEdge.fuiPanel.bright and not category.fuiPanel.bright,
        "the selected category highlights only its icon edge")
    row:ApplyBorderArt()
    check(row.Button.Border:GetAlpha() == 0, "spell borders stay themed after a visual update")
    row.Button:Click()
    check(M.spellClicked and row.Button.Icon:GetAlpha() == 1, "spell controls and icons remain intact")
    check(talents.Background:GetAlpha() == 0 and talents.ClassBackground:GetAlpha() == 0
        and talents.BackgroundBorder:GetAlpha() == 0 and talents.fuiTreeEdge
        and treeHeader.MainRing:GetAlpha() == 0 and treeHeader.fuiTalentIconEdge,
        "Camelot talent backgrounds and copper artwork are replaced with gold edges")
    do
        local point, relative, anchor = treeHeader.Text:GetPoint()
        check(point == "TOP" and relative == treeHeader.Icon and anchor == "BOTTOM",
            "the talent tree number is centered below its icon")
    end
    check(not talents.fuiTreeEdge.fuiPanel.lines[2]:IsShown(),
        "the bottom tree border does not cross the Apply Changes button")
    talents:SetBackgroundAnimationsPlaying(true)
    check(not backgroundAnim.playing and talents.Clouds1:GetAlpha() == 0 and commitAnim.playing,
        "background animations stay stopped without disabling talent interaction effects")
    local currency = talents.ClassCurrencyDisplay.CurrentAmountContainer
    local point, relative, relativePoint = currency.CurrencyAmount:GetPoint()
    check(talents.fuiDividerVerticalLeft and talents.fuiDividerVerticalRight
        and point == "CENTER" and relative == currency and relativePoint == "CENTER",
        "talent trees have separators and the unspent amount is centered")
    local cPoint, cRel, cRelPoint, cX, cY = talents.ClassCurrencyDisplay:GetPoint()
    check(cPoint == "BOTTOMLEFT" and cRel == talents and cRelPoint == "BOTTOMLEFT" and cX == 20 and cY == 30,
        "the unspent talent points box keeps its own place on the page")
    currency.CurrencyAmount:SetText("1")
    local _, _, _, oneX, oneY = currency.CurrencyAmount:GetPoint()
    currency.CurrencyAmount:SetText("5")
    local _, _, _, fiveX, fiveY = currency.CurrencyAmount:GetPoint()
    check(math.abs(oneX + 1.5) < 0.01 and math.abs(oneY + 1) < 0.01 and fiveX == 0 and math.abs(fiveY + 1) < 0.01
        and not currency.CurrencyAmount:GetPoint(2),
        "the unspent talent points number sits in the middle of its box")
    talentTab:SetTabSelected(true)
    local tabPoint, tabAnchor, tabRelative, tabX, tabY = talentTab.Text:GetPoint()
    check(tabPoint == "CENTER" and tabAnchor == talentTab and tabRelative == "CENTER" and tabX == 0 and tabY == 0,
        "talent tab labels stay centered after selection")
    talentNode:Click()
    check(M.talentClicked and talentNode.Icon:GetAlpha() == 1, "talent nodes remain interactive and visible")
    talents:RefreshTreeHeaders()
    check(treeHeader.MainRing:GetAlpha() == 0, "talent headers are restyled after they are rebuilt")
    row.Backplate:SetAlpha(1)
    EventRegistry.callbacks["PlayerSpellsFrame.SpellBookFrame.DisplayedSpellsChanged"]()
    check(row.Backplate:GetAlpha() == 0, "recycled spell rows are restyled after page changes")
end

do
    local container = CreateFrame("Frame", "MirrorTimerContainer", UIParent)
    local timer = CreateFrame("Frame", nil, container)
    timer.StatusBar = CreateFrame("StatusBar", nil, timer)
    timer.StatusBar.SetStatusBarTexture = function(self, tex) self._fill = tex end
    timer.StatusBar.SetStatusBarColor = function(self, r, g, b) self._fillColor = { r, g, b } end
    timer.Border, timer.TextBorder, timer.Text = timer:CreateTexture(), timer:CreateTexture(), timer:CreateFontString()
    local bg = timer:CreateTexture()
    bg.GetAtlas = function() return "ui-castingbar-background" end
    timer.GetRegions = function() return bg end
    timer.Setup = function(self, kind) self.timer = kind; self.StatusBar:SetStatusBarTexture("native") end
    container.mirrorTimers = { timer }
    M.fire("ADDON_LOADED", "Blizzard_MirrorTimer")
    timer:Setup("BREATH")
    local point, anchor, relative = timer.Text:GetPoint()
    check(timer.Border:GetAlpha() == 0 and timer.TextBorder:GetAlpha() == 0 and bg:GetAlpha() == 0
        and timer.StatusBar._fill == ns.FLAT and timer.StatusBar._fillColor[3] > timer.StatusBar._fillColor[1]
        and point == "CENTER" and anchor == timer.StatusBar and relative == "CENTER",
        "breath timer uses a flat blue bar and centered native text")
    timer:Setup("EXHAUSTION")
    check(timer.StatusBar._fill == ns.FLAT and timer.StatusBar._fillColor[1] == ns.C.gold[1],
        "reused fatigue timer keeps its themed appearance")
end

do
    MultiCastFlyoutFrame = CreateFrame("Frame", "MultiCastFlyoutFrame", UIParent)
    MultiCastFlyoutFrame.top = MultiCastFlyoutFrame:CreateTexture()
    local button = CreateFrame("Button", "MultiCastActionButton1", MultiCastFlyoutFrame)
    button.icon, button.overlay = button:CreateTexture(), button:CreateTexture()
    button.HotKey, button.Count, button.Name, button.cooldown = false, false, false, false
    MultiCastFlyoutFrame.buttons = { button }
    MultiCastFlyoutFrameOpenButton = CreateFrame("Button", "MultiCastFlyoutFrameOpenButton", MultiCastFlyoutFrame)
    M.fire("SPELLS_CHANGED")
    check(button.fuiPanel and button.overlay:GetAlpha() == 0 and MultiCastFlyoutFrame.fuiPanel
        and MultiCastFlyoutFrame.top:GetAlpha() == 0 and MultiCastFlyoutFrameOpenButton.fuiTotemArrow,
        "native totem flyout uses themed panels and keeps its buttons")
    LootFrame = CreateFrame("Frame", "LootFrame", UIParent)
    LootFrameElementMixin = { Init = function() end }
    M.fire("LOOT_OPENED")
    local row = CreateFrame("Frame", nil, LootFrame)
    row.NameFrame, row.BorderFrame = row:CreateTexture(), row:CreateTexture()
    row.Item = CreateFrame("Button", nil, row)
    LootFrameElementMixin.Init(row)
    check(LootFrame.fuiPanel and row.fuiPanel and row.Item.fuiLootEdge
        and row.NameFrame:GetAlpha() == 0 and row.BorderFrame:GetAlpha() == 0,
        "loot rows use themed panels and retain their native item button")
    LootFrame, LootFrameElementMixin = nil, nil
end
do
    local originalBool = C_CVar.GetCVarBool
    local oldNum, oldLoot, oldModified = GetNumLootItems, LootSlot, IsModifiedClick
    local oldCan, oldCost, oldMoney, oldRepair = CanMerchantRepair, GetRepairAllCost, GetMoney, RepairAllItems
    local looted, repairs, modifier, money = {}, 0, false, 100
    C_CVar.GetCVarBool = function() return true end
    GetNumLootItems = function() return 2 end
    LootSlot = function(slot) looted[#looted + 1] = slot end
    IsModifiedClick = function() return modifier end
    ns.O().qolQuickLoot = true; M.fire("LOOT_OPENED")
    check(#looted == 2 and looted[1] == 2, "quick loot takes slots when auto loot is enabled")
    modifier = true; M.fire("LOOT_OPENED")
    check(#looted == 2, "the auto-loot modifier preserves manual looting")
    ns.O().qolQuickLoot = false
    CanMerchantRepair = function() return true end
    GetRepairAllCost = function() return 40, true end
    GetMoney = function() return money end
    RepairAllItems = function(guild) if not guild then repairs = repairs + 1 end end
    ns.O().qolAutoRepair = true; M.fire("MERCHANT_SHOW")
    money = 10; M.fire("MERCHANT_SHOW")
    check(repairs == 1, "auto repair uses personal funds only when affordable")
    ns.O().qolAutoRepair = false
    C_CVar.GetCVarBool = originalBool
    GetNumLootItems, LootSlot, IsModifiedClick = oldNum, oldLoot, oldModified
    CanMerchantRepair, GetRepairAllCost, GetMoney, RepairAllItems = oldCan, oldCost, oldMoney, oldRepair
end
do
    local saved = { AcceptQuest, IsQuestCompletable, CompleteQuest, GetNumQuestChoices, GetQuestReward, IsShiftKeyDown }
    local accepted, completed, rewarded, choices, shift = 0, 0, 0, 0, false
    AcceptQuest = function() accepted = accepted + 1 end
    IsQuestCompletable = function() return true end
    CompleteQuest = function() completed = completed + 1 end
    GetNumQuestChoices = function() return choices end
    GetQuestReward = function(index) if index == 0 then rewarded = rewarded + 1 end end
    IsShiftKeyDown = function() return shift end
    M.fire("QUEST_DETAIL"); M.fire("QUEST_PROGRESS"); M.fire("QUEST_COMPLETE")
    check(accepted == 0 and completed == 0 and rewarded == 0, "quest automation is off by default")
    ns.O().qolAutoQuestAccept, ns.O().qolAutoQuestTurnIn = true, true
    M.fire("QUEST_DETAIL"); M.fire("QUEST_PROGRESS"); M.fire("QUEST_COMPLETE")
    choices = 2; M.fire("QUEST_COMPLETE")
    shift = true; M.fire("QUEST_DETAIL"); M.fire("QUEST_PROGRESS"); M.fire("QUEST_COMPLETE")
    check(accepted == 1 and completed == 1 and rewarded == 1, "quest automation pauses on Shift and never picks a reward")
    ns.O().qolAutoQuestAccept, ns.O().qolAutoQuestTurnIn = false, false
    AcceptQuest, IsQuestCompletable, CompleteQuest, GetNumQuestChoices, GetQuestReward, IsShiftKeyDown = unpack(saved)
end
ns.SetupOptions()
ns.OpenOptions()
local settingsWindow = ns.optionsWindow
check(settingsWindow and settingsWindow:IsShown() and #settingsWindow.tabs == 6,
    "Forever UI opens a categorized settings window")
check(settingsWindow.heading:GetText() == "General & QoL", "settings start with general and quality of life")
settingsWindow.tabs[2]:Click()
check(settingsWindow.heading:GetText() == "UI Modules", "category buttons switch settings pages")
settingsWindow.content._scripts.OnMouseWheel(settingsWindow.content, -1)
check(settingsWindow.offset == 0 and settingsWindow.smooth.target == 44, "a wheel notch over the settings glides instead of jumping")
ns.Smooth.Finish()
check(settingsWindow.offset == 1, "long settings categories scroll without changing pages")
settingsWindow.scrollbar:GetScript("OnValueChanged")(settingsWindow.scrollbar, 2 * 44 + 10)
do
    local _, _, _, _, settingsShift = settingsWindow.smooth.content:GetPoint()
    check(settingsWindow.offset == 2 and settingsShift == 10 and #settingsWindow.rows == 10
        and settingsWindow.rows[1]:GetParent() == settingsWindow.smooth.content, "dragging the settings scrollbar moves the list by pixel")
end
settingsWindow.tabs[1]:Click()
local quickRow
for _, row in ipairs(settingsWindow.rows) do if row.entry and row.entry.name == "Quicker auto loot" then quickRow = row end end
if quickRow then
    local before = ns.Opt("qolQuickLoot")
    quickRow.action:Click()
    check(ns.Opt("qolQuickLoot") ~= before, "categorized setting toggles the original option")
    quickRow.action:Click()
else check(false, "quick loot setting is available in its category") end
settingsWindow:Hide()
check(#ns.errors == 0, "still no errors: " .. tostring(ns.errors[1]))

do -- the audit's fixes
    local oldPlayer, oldKnown, oldBook = IsPlayerSpell, IsSpellKnown, C_SpellBook
    IsPlayerSpell, IsSpellKnown = nil, nil
    C_SpellBook = { IsSpellKnown = function(id) return id == 9787 end }
    check(ns.SpellKnown(9787) and not ns.SpellKnown(9788) and not ns.SpellKnown(nil),
        "spells are known through C_SpellBook when the old globals are gone")
    IsPlayerSpell, IsSpellKnown, C_SpellBook = oldPlayer, oldKnown, oldBook

    ns.Err("test", "boom"); ns.Err("test", "boom"); ns.Err("test", "boom")
    check(#ns.errors == 1 and ns.errors[1] == "test: boom  (x3)" and ns.db.lastErrors == ns.errors,
        "a repeating error is counted once and kept in the saved settings")
    ns.Err("test", "other")
    check(#ns.errors == 2 and ns.errors[1] == "test: other", "a new error goes on top")
    for i = #ns.errors, 1, -1 do table.remove(ns.errors, i) end

    local registered = {}
    for _, f in ipairs(M.frames or {}) do registered[f] = true end
    local ok = pcall(ns.On, "FUI_TEST_EVENT", function() end)
    check(ok, "registering an event never throws")
end

do -- Camelot reputation and skill rows are recycled and use different frame types.
    local oldRep, oldSkills, oldMixin = ReputationFrame, SkillsFrame, ScrollBoxListMixin
    local oldItem, oldButton, oldName = MerchantItem1, MerchantItem1ItemButton, MerchantItem1NameFrame
    local function progress(kind)
        local bar = CreateFrame(kind, nil, UIParent)
        bar.FillArea = CreateFrame("Frame", nil, bar)
        bar.Fill = bar:CreateTexture()
        bar.Fill.GetAtlas = function(self) return self._atlas end
        bar.Fill.SetTexture = function(self, texture) self._texture, self._atlas = texture, nil end
        bar.Fill.SetVertexColor = function(self, r, g, b) self._vertex = {r, g, b} end
        bar.Fill:SetAtlas("common-stat-bar-blue")
        bar.SetFillPercent = function(self, value) self._percent = value end
        return bar
    end
    local repBar, skillBar, detailBar = progress("Frame"), progress("StatusBar"), progress("StatusBar")
    local repRow, skillRow = { Content = { ReputationBar = repBar } }, { Content = { SkillsBar = skillBar } }
    local function box(row)
        return {
            ForEachFrame = function(_, callback) callback(row) end,
            RegisterCallback = function(self, _, callback, owner) self.callback, self.owner = callback, owner end,
        }
    end
    ScrollBoxListMixin = { Event = { OnInitializedFrame = "row" } }
    ReputationFrame = { ScrollBox = box(repRow) }
    SkillsFrame = { ScrollBox = box(skillRow), SkillDetailFrame = { RankBar = detailBar } }
    M.fire("UPDATE_FACTION")
    check(repBar.fuiPageBar and skillBar.fuiPageBar and detailBar.fuiPageBar,
        "reputation Frame bars and the actual SkillsFrame bars are styled")
    check(repBar.Fill._texture == ns.FLAT and repBar.Fill._vertex[3] == 0.76,
        "the native blue progress fill is made flat and remains blue")
    repBar.Fill:SetAtlas("common-stat-bar-green"); repBar:SetFillPercent(0.5)
    check(repBar.Fill._texture == ns.FLAT and repBar.Fill._vertex[2] == 0.66 and repBar._percent == 0.5,
        "recycled progress bars retain Blizzard's new value and reaction colour")
    local nextBar = progress("Frame")
    ReputationFrame.ScrollBox.callback(ReputationFrame.ScrollBox.owner, { Content = { ReputationBar = nextBar } })
    check(nextBar.fuiPageBar ~= nil, "newly initialized scroll rows are styled")
    MerchantItem1 = CreateFrame("Frame", "MerchantItem1", UIParent)
    MerchantItem1.SlotTexture = MerchantItem1:CreateTexture()
    MerchantItem1NameFrame = MerchantItem1:CreateTexture()
    MerchantItem1ItemButton = CreateFrame("Button", "MerchantItem1ItemButton", MerchantItem1)
    M.fire("MERCHANT_SHOW")
    check(MerchantItem1.fuiPanel and MerchantItem1ItemButton.fuiMerchantEdge
        and MerchantItem1.SlotTexture._alpha == 0 and MerchantItem1NameFrame._alpha == 0,
        "vendor item rows receive the theme while their original button stays present")
    do
        local oldFrame, oldBG, oldCount = MerchantFrame, BuybackBG, GetNumBuybackItems
        local oldMoney, oldSecond = MerchantItem1MoneyFrame, MerchantItem2
        local oldBuybackUpdate, oldMerchantUpdate = MerchantFrame_UpdateBuybackInfo, MerchantFrame_UpdateMerchantInfo
        MerchantFrame = CreateFrame("Frame", nil, UIParent); MerchantFrame.selectedTab = 2
        BuybackBG = MerchantFrame:CreateTexture()
        GetNumBuybackItems = function() return 1 end
        local label = MerchantItem1:CreateFontString(); MerchantItem1.Name = label
        label:SetSize(100, 30); label:SetPoint("LEFT", MerchantItem1, "LEFT", 40, 0)
        label.GetWordWrap = function(self) return self._wrap ~= false end
        label.SetWordWrap = function(self, wrap) self._wrap = wrap end
        MerchantItem1MoneyFrame = CreateFrame("Frame", nil, MerchantItem1)
        MerchantItem1MoneyFrame:SetPoint("BOTTOMLEFT", MerchantItem1, "BOTTOMLEFT", 40, 1)
        MerchantItem1ItemButton:SetPoint("TOPLEFT", MerchantItem1, "TOPLEFT", 0, 0)
        local clicked = false
        MerchantItem1ItemButton:SetScript("OnClick", function() clicked = true end)
        MerchantItem2 = CreateFrame("Frame", "MerchantItem2", UIParent)
        MerchantFrame_UpdateBuybackInfo = function() MerchantFrame.selectedTab = 2 end
        MerchantFrame_UpdateMerchantInfo = function() MerchantFrame.selectedTab = 1 end
        M.fire("MERCHANT_SHOW")
        MerchantFrame_UpdateBuybackInfo()
        M.fire("MERCHANT_UPDATE")
        local _, _, _, nameX, nameY = label:GetPoint()
        local _, _, _, priceX, priceY = MerchantItem1MoneyFrame:GetPoint()
        local _, _, _, iconX, iconY = MerchantItem1ItemButton:GetPoint()
        check(BuybackBG:GetAlpha() == 0 and nameX == 46 and nameY == -5
            and priceX == 46 and priceY == 5 and iconX == 4 and iconY == -4
            and label:GetHeight() == 14 and label._wrap == false,
            "buyback cards align icon, one-line name and price on the dark background")
        check(not MerchantItem2.fuiPanel.bg:IsShown(), "empty buyback cards have no visible outline")
        MerchantItem1ItemButton:Click()
        check(clicked, "the buyback item keeps its original click handler")
        MerchantFrame_UpdateMerchantInfo()
        local _, _, _, restoredX = label:GetPoint()
        check(restoredX == 40 and label:GetHeight() == 30 and label._wrap
            and MerchantItem2.fuiPanel.bg:IsShown(), "merchant tab restores its original layout")
        MerchantFrame, BuybackBG, GetNumBuybackItems = oldFrame, oldBG, oldCount
        MerchantItem1MoneyFrame, MerchantItem2 = oldMoney, oldSecond
        MerchantFrame_UpdateBuybackInfo, MerchantFrame_UpdateMerchantInfo = oldBuybackUpdate, oldMerchantUpdate
    end
    ReputationFrame, SkillsFrame, ScrollBoxListMixin = oldRep, oldSkills, oldMixin
    MerchantItem1, MerchantItem1ItemButton, MerchantItem1NameFrame = oldItem, oldButton, oldName
end

do
    -- /fui perf: frame times and each addon's share, from the game's addon profiler
    local oldProf, oldNum, oldInfo = C_AddOnProfiler, C_AddOns.GetNumAddOns, C_AddOns.GetAddOnInfo
    local oldLoaded = C_AddOns.IsAddOnLoaded
    local per = { ForeverUI = 0.2, OpenMap = 1.5, Questie = 0.6 }
    local order = { "ForeverUI", "OpenMap", "Questie" }
    C_AddOnProfiler = {
        IsEnabled = function() return true end,
        GetAddOnMetric = function(name) return per[name] or 0 end,
        GetOverallMetric = function() return 2.3 end,
        GetApplicationMetric = function() return 3.5 end,
    }
    C_AddOns.GetNumAddOns = function() return #order end
    C_AddOns.GetAddOnInfo = function(i) return order[i] end
    C_AddOns.IsAddOnLoaded = function() return true end
    ForeverUIDB.perfLog = nil
    local oldOM = OpenMap
    local stitch = { closeSteps = { culling = { ms = 0.3, worst = 9 }, sea = { ms = 0.01, worst = 0.1 } } }
    OpenMap = { MapStitch = stitch }
    SlashCmdList.FOREVERUI("perf 2")
    check(stitch.closeSteps.culling.worst == 0 and type(stitch.bench) == "table",
        "/fui perf starts OpenMap's step timings afresh and turns on its part timings")
    stitch.closeSteps.culling.worst = 12.5
    stitch.bench["every addon's pins rescaled"] = 40
    for _ = 1, 30 do M.update(0.1) end
    local run = ForeverUIDB.perfLog and ForeverUIDB.perfLog[1]
    check(run and run.openMapSteps[1].name == "culling" and run.openMapSteps[1].worst == 12.5 and #run.openMapSteps == 1
        and run.openMapParts[1].ms == 2 and stitch.bench == nil and run.hitches == 20,
        "/fui perf keeps OpenMap's slowest steps and parts, and counts frames over 33 ms")
    OpenMap = oldOM
    check(run and run.frames >= 19 and math.abs(run.frameMs - 100) < 0.01 and math.abs(run.addonsMs - 2.3) < 0.01
        and math.abs(run.gameMs - 3.5) < 0.01, "/fui perf records frame times and the addons' share")
    check(run and run.top[1].name == "OpenMap" and math.abs(run.top[1].avg - 1.5) < 0.01 and run.top[3].name == "ForeverUI",
        "/fui perf ranks the addons by time a frame")
    local before = #ForeverUIDB.perfLog
    local oldMap = WorldMapFrame
    WorldMapFrame = { IsShown = function() return false end }
    SlashCmdList.FOREVERUI("perf map 2")
    for _ = 1, 30 do M.update(0.1) end
    check(#ForeverUIDB.perfLog == before, "/fui perf map waits for the map to open")
    WorldMapFrame = oldMap
    SlashCmdList.FOREVERUI("perf")
    SlashCmdList.FOREVERUI("perf 2")
    for _ = 1, 30 do M.update(0.1) end
    check(#ForeverUIDB.perfLog == before + 1, "/fui perf again stops a run, and the next one starts afresh")
    C_AddOnProfiler, C_AddOns.GetNumAddOns, C_AddOns.GetAddOnInfo, C_AddOns.IsAddOnLoaded = oldProf, oldNum, oldInfo, oldLoaded
end

-- Loot feed (2026-12-01): what you pick up, as fading lines.
do
    local L = ns.LootFeed
    check(L and L.frame and ns.modules.lootfeed.built, "the loot feed is built")
    local maul = "|cff1eff00|Hitem:2070::::::::|h[Birchwood Maul]|h|r"
    local link, n = L.Parse("You receive loot: " .. maul .. "x3.")
    check(link == maul and n == 3, "a loot message gives the item and how many")
    link, n = L.Parse("You receive loot: " .. maul .. ".")
    check(link == maul and n == 1, "one item without a count")
    check(L.Parse("Bob receives loot: " .. maul .. ".") == nil, "someone else's loot isn't yours")
    L.entries = {}


    L.AddItem(maul, 1)
    L.AddItem(maul, 2)
    check(#L.entries == 1 and L.entries[1].count == 3, "the same item within a moment adds to its line")
    check(L.frame.lines[1]:IsShown() and L.frame.lines[1].text:GetText():find("Birchwood Maul", 1, true)
        and L.frame.lines[1].text:GetText():find("x3", 1, true), "the line shows the name and x3")
    L.AddMoney(1234)
    check(#L.entries == 2 and L.frame.lines[1].entry.money == 1234, "looted money shows too, newest at the bottom")
    M.advance(L.HOLD + L.FADE / 2)
    L.Fade()
    local a = L.frame.lines[1]:GetAlpha()
    check(a > 0 and a < 1, "after a few seconds a line fades")
    M.advance(L.FADE)
    L.Fade()
    check(#L.entries == 0 and not L.frame.lines[1]:IsShown(), "and then it's gone")
    for i = 1, L.MAX + 3 do L.AddItem("|cffffffff|Hitem:" .. (100 + i) .. "::::::::|h[Thing " .. i .. "]|h|r", 1) end
    check(#L.entries == L.MAX, "no more than " .. L.MAX .. " lines at once")
    -- A hidden message: the bags tell what came in.
    L.entries = {}
    L.bags = { [2589] = { count = 2 } }
    local savedC = C_Container
    C_Container = { GetContainerNumSlots = function(bag) return bag == 0 and 1 or 0 end,
        GetContainerItemInfo = function() return { itemID = 2589, stackCount = 6, hyperlink = "|cffffffff|Hitem:2589::::::::|h[Linen Cloth]|h|r" } end }
    L.DiffBags()
    C_Container = savedC
    check(#L.entries == 1 and L.entries[1].count == 4 and L.entries[1].name == "Linen Cloth",
        "with the message hidden, the bags say 4 Linen Cloth came in")
    L.entries = {}
    L.Layout()
end
-- Style 1: health in the unit's colour, and the panel reaching in behind the portrait.
do
    local health = TargetFrame.TargetFrameContent.TargetFrameContentMain.HealthBarsContainer.HealthBar
    local saved = { UnitIsPlayer, UnitClass, RAID_CLASS_COLORS, UnitReaction, UnitIsTapDenied }
    UnitIsPlayer = function(unit) return unit == "target" end
    UnitClass = function() return "Paladin", "PALADIN" end
    RAID_CLASS_COLORS = { PALADIN = { r = 0.96, g = 0.55, b = 0.73 } }
    health:SetStatusBarColor(0, 1, 0)
    local c = health._fillColor
    check(math.abs(c[1] - 0.96 * 0.9) < 0.001 and math.abs(c[3] - 0.73 * 0.9) < 0.001,
        "a player target's health is in their class colour")
    UnitIsPlayer = function() return false end
    UnitReaction = function() return 2 end
    health:SetStatusBarColor(0, 1, 0)
    check(health._fillColor[1] > health._fillColor[2], "a hostile creature's health is red")
    UnitIsTapDenied = function() return true end
    health:SetStatusBarColor(0, 1, 0)
    check(health._fillColor[1] == 0.5 and health._fillColor[2] == 0.5, "a creature tagged by someone else is grey")
    UnitIsPlayer, UnitClass, RAID_CLASS_COLORS, UnitReaction, UnitIsTapDenied = saved[1], saved[2], saved[3], saved[4], saved[5]
    local skin = TargetFrame.fuiTargetSkin
    local _, rel, _, x = skin.panel:GetPoint(2)
    check(skin.panel and skin.panel ~= skin.body and rel == skin.body and x >= 4
        and skin.panel:GetFrameLevel() <= TargetFrame:GetFrameLevel(),
        "the target panel reaches behind the portrait and sits under it")
    -- Target of target built like the target frame (2026-12-09)
    local tot = TargetFrame.totFrame
    check(tot and tot.fuiTargetOfTargetSkin, "target of target is styled for the next checks")
    if tot and tot.fuiTargetOfTargetSkin then
        local totSkin = tot.fuiTargetOfTargetSkin
        local pPoint, pRelative, pAnchor = tot.Portrait:GetPoint()
        check(tot.HealthBar.fuiUnitBar.edge and tot.ManaBar.fuiUnitBar.edge and tot.HealthBar.fuiTargetHealth
            and totSkin.panel and totSkin.panel ~= totSkin.body
            and pPoint == "RIGHT" and pRelative == totSkin.body and pAnchor == "LEFT",
            "target of target has gold-edged bars and its panel reaches in behind the portrait")
        local SECRET = {}
        local kept = { issecretvalue, UnitIsPlayer, UnitIsUnit, UnitClass, RAID_CLASS_COLORS }
        issecretvalue = function(v) return v == SECRET end
        UnitIsPlayer = function(unit) if unit == "targettarget" then return SECRET end return unit == "player" end
        UnitIsUnit = function(a, b) return a == "targettarget" and b == "player" end
        UnitClass = function(unit) if unit == "player" then return "Paladin", "PALADIN" end return SECRET, SECRET end
        RAID_CLASS_COLORS = { PALADIN = { r = 0.96, g = 0.55, b = 0.73 } }
        tot.HealthBar:SetStatusBarColor(0, 1, 0)
        local c = tot.HealthBar._fillColor
        check(c and math.abs(c[1] - 0.96 * 0.9) < 0.001 and math.abs(c[3] - 0.73 * 0.9) < 0.001,
            "target of target on yourself is in your class colour even when the game keeps it secret")
        issecretvalue, UnitIsPlayer, UnitIsUnit, UnitClass, RAID_CLASS_COLORS = kept[1], kept[2], kept[3], kept[4], kept[5]
    end
end

-- The game's party frames hide while HealBot is loaded.
do
    local savedParty, savedFlag = _G.PartyFrame, M.loadedAddons.HealBot
    local group = CreateFrame("Frame")
    group.MemberFrame1 = CreateFrame("Button", nil, group)
    local member = group.MemberFrame1
    member.EnableMouse = function(self, on) self.mouseOn = on and true or false end
    member.IsMouseEnabled = function(self) return self.mouseOn end
    member:EnableMouse(true)
    _G.PartyFrame = group
    M.loadedAddons.HealBot = nil
    ns.UpdatePartyHide()
    check(group:GetAlpha() == 1, "without HealBot the party frames stay")
    -- A member with a portrait keeps it (and its ring), clickable to target.
    member.Portrait, member.Name, member.Texture = member:CreateTexture(), member:CreateFontString(), member:CreateTexture()
    local ring, role = member:CreateTexture(), member:CreateTexture()
    member.fuiPartySkin = { portrait = ring, role = role }
    member.HealthBarContainer = CreateFrame("Frame", nil, member)
    member.ManaBar = CreateFrame("StatusBar", nil, member)
    member.GetChildren = function() return member.HealthBarContainer, member.ManaBar end
    member.GetRegions = function() return member.Portrait, member.Name, member.Texture, ring, role end
    member.GetLeft, member.GetRight, member.GetTop, member.GetBottom = function() return 10 end, function() return 130 end,
        function() return 500 end, function() return 450 end
    member.Portrait.GetLeft, member.Portrait.GetRight, member.Portrait.GetTop, member.Portrait.GetBottom = function() return 14 end,
        function() return 54 end, function() return 495 end, function() return 455 end
    member.SetHitRectInsets = function(self, l, r, t, b) self.insets = { l, r, t, b } end
    member.GetHitRectInsets = function(self) return unpack(self.insets or { 0, 0, 0, 0 }) end
    M.loadedAddons.HealBot = true
    ns.UpdatePartyHide()
    local ins = member.insets or {}
    check(group:GetAlpha() == 1 and member.Portrait:GetAlpha() == 1 and ring:GetAlpha() == 1 and role:GetAlpha() == 1
        and member:IsMouseEnabled(),
        "with HealBot each party member keeps a clickable portrait")
    check(member.Name:GetAlpha() == 0 and member.Texture:GetAlpha() == 0
        and member.HealthBarContainer:GetAlpha() == 0 and member.ManaBar:GetAlpha() == 0,
        "their bars, name and backdrop are hidden")
    check(ins[1] == 4 and ins[2] == 76 and ins[3] == 5 and ins[4] == 5, "only the portrait takes clicks")
    M.fire("GROUP_ROSTER_UPDATE")
    check(member.Portrait:GetAlpha() == 1 and member.Name:GetAlpha() == 0 and member.insets[2] == 76,
        "a group change keeps the portraits-only look")
    ns.O().partyHideWithHealBot = false
    ns.UpdatePartyHide()
    check(member.Name:GetAlpha() == 1 and member.HealthBarContainer:GetAlpha() == 1 and member.insets[2] == 0
        and member:IsMouseEnabled(),
        "switching the setting off brings the full frames back")
    -- A member frame without a portrait is still hidden whole.
    ns.O().partyHideWithHealBot = nil
    local bare = CreateFrame("Button", nil, group)
    bare.EnableMouse = function(self, on) self.mouseOn = on and true or false end
    bare.IsMouseEnabled = function(self) return self.mouseOn end
    bare:EnableMouse(true)
    group.MemberFrame1 = bare
    ns.UpdatePartyHide()
    check(bare:GetAlpha() == 0 and not bare:IsMouseEnabled(), "a member frame without a portrait is hidden")
    ns.O().partyHideWithHealBot = false
    ns.UpdatePartyHide()
    check(bare:GetAlpha() == 1 and bare:IsMouseEnabled(), "and comes back with the setting off")
    ns.O().partyHideWithHealBot = nil
    _G.PartyFrame, M.loadedAddons.HealBot = savedParty, savedFlag
end
do -- the removed herb and ore sparkles give the game's settings back once
    check(ns.NodeGlow == nil, "the herb and ore sparkles are gone")
    local cv = { SoftTargetInteract = "3", SoftTargetIconGameObject = "1", SoftTargetInteractRange = "15", SoftTargetInteractArc = "2" }
    local real = C_CVar
    C_CVar = { GetCVar = function(k) return cv[k] end, SetCVar = function(k, v) cv[k] = v end,
        GetCVarDefault = function(k) return ({ SoftTargetInteract = "1", SoftTargetIconGameObject = "0", SoftTargetInteractArc = "0" })[k] end }
    ns.db.nodeGlowState = { nodeGlowCVars = { SoftTargetInteract = "3", SoftTargetIconGameObject = false, SoftTargetInteractRange = "8", SoftTargetInteractArc = "2" } }
    ns.RestoreGlowSettings()
    check(cv.SoftTargetInteractRange == "8", "a setting of the player's own comes back")
    check(cv.SoftTargetInteract == "1" and cv.SoftTargetInteractArc == "0", "one the sparkles had set goes to the game's default")
    check(cv.SoftTargetIconGameObject == "1" and ns.db.nodeGlowState == nil, "an unknown one is left alone, and it happens once")
    cv.SoftTargetInteract = "3"; ns.RestoreGlowSettings()
    check(cv.SoftTargetInteract == "3", "a later choice, or another addon's, is not touched")
    C_CVar = real
end
if failed > 0 then
    M.realPrint("FAILED: " .. failed)
    error("Forever UI: " .. failed .. " checks failed")
else
    M.realPrint("ALL CHECKS PASSED")
end

