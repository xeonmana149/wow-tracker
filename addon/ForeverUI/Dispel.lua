-- Clickable dispel indicators. Unit and spell attributes are configured only
-- outside combat; aura changes affect textures, never protected attributes.
local _, ns = ...
local TYPES = { "Magic", "Curse", "Poison", "Disease" }
local COLOR = {
    Magic = { 0.38, 0.65, 1 }, Curse = { 0.72, 0.45, 0.90 },
    Poison = { 0.37, 0.78, 0.40 }, Disease = { 0.78, 0.57, 0.28 },
}
local ALERT = "Interface\\AddOns\\ForeverUI\\Art\\dispel-alert.ogg"
-- Prefer broader spells when learned; use spell names supplied by the client.
local SPELLS = {
    PALADIN = { Magic = { 4987 }, Poison = { 4987, 1152 }, Disease = { 4987, 1152 } },
    PRIEST = { Magic = { 988, 527 }, Disease = { 552, 528 } },
    DRUID = { Curse = { 2782 }, Poison = { 2893, 8946 } },
    MAGE = { Curse = { 475 } },
    SHAMAN = { Poison = { 526 }, Disease = { 2870 } },
}

local function known(id)
    for _, fn in ipairs({ IsPlayerSpell or false, IsSpellKnown or false, (C_SpellBook and C_SpellBook.IsSpellKnown) or false }) do
        if type(fn) == "function" then
            local ok, result = pcall(fn, id)
            if ok and not ns.Secret(result) and result == true then return true end
        end
    end
    return false
end

local function spellName(id)
    if C_Spell and type(C_Spell.GetSpellName) == "function" then
        local ok, name = pcall(C_Spell.GetSpellName, id)
        if ok and not ns.Secret(name) and type(name) == "string" and name ~= "" then return name end
    end
end

local function available()
    local _, class = UnitClass("player")
    if ns.Secret(class) or type(class) ~= "string" then return {} end
    local list = SPELLS[class]
    local result = {}
    if not list then return result end
    for _, kind in ipairs(TYPES) do
        for _, id in ipairs(list[kind] or {}) do
            local name = known(id) and spellName(id)
            if name then result[kind] = name; break end
        end
    end
    return result
end

local function characterKey()
    local name = UnitName("player")
    local realm = GetRealmName and GetRealmName() or ""
    if ns.Secret(name) or ns.Secret(realm) or type(name) ~= "string" or name == "" or type(realm) ~= "string" then return end
    return realm .. ":" .. name
end

-- Returns the debuff types on `unit`, and whether any type was hidden from
-- us. In combat the client hands addons a debuff's type as a secret value,
-- so it can't be read until combat ends (2026-11-26: "only pings when not in
-- combat ... should go purple and make the sound as soon as I can decurse").
local function scan(unit)
    local found, hidden, count = {}, false, 0
    if not (C_UnitAuras and type(C_UnitAuras.GetAuraDataByIndex) == "function") then return found, hidden, count end
    for i = 1, 40 do
        local ok, aura = pcall(C_UnitAuras.GetAuraDataByIndex, unit, i, "HARMFUL")
        if not ok then hidden = true; break end
        if aura == nil then break end
        count = count + 1
        if ns.Secret(aura) or type(aura) ~= "table" then hidden = true; break end
        local kind = aura.dispelName
        if ns.Secret(kind) then
            hidden = true
        elseif type(kind) == "string" and COLOR[kind] then
            found[kind] = true
        end
    end
    return found, hidden, count
end

-- The client can still filter for "debuffs you can remove" while their
-- details are hidden: any aura it returns under such a filter is one of
-- yours to cure, even if we can't see what it is. Two candidates
-- (2026-11-26, second pass - "decursive still aint fixed"): the newer
-- RAID_PLAYER_DISPELLABLE and the long-standing RAID, which on harmful
-- auras means "ones you can dispel". Each is checked out of combat and
-- dropped for the session if it disagrees with what we can read.
local FILTERS = { "HARMFUL|RAID_PLAYER_DISPELLABLE", "HARMFUL|RAID" }
local function countWith(unit, filter)
    if not (C_UnitAuras and type(C_UnitAuras.GetAuraDataByIndex) == "function") then return nil end
    local n = 0
    for i = 1, 40 do
        local ok, aura = pcall(C_UnitAuras.GetAuraDataByIndex, unit, i, filter)
        if not ok then return nil end
        if aura == nil then break end
        n = n + 1
    end
    return n
end

local function inCombat()
    if type(InCombatLockdown) ~= "function" then return false end
    local ok, v = pcall(InCombatLockdown)
    return ok and not ns.Secret(v) and v and true or false
end

local m = ns.Module("dispel", "Dispel indicators", function(self)
    self.rows = {}
    for _, event in ipairs({ "PLAYER_ENTERING_WORLD", "PLAYER_REGEN_ENABLED", "SPELLS_CHANGED", "GROUP_ROSTER_UPDATE", "UNIT_AURA" }) do
        ns.On(event, function(_, unit)
            if event == "UNIT_AURA" then self:UpdateAuras(unit) else self:Refresh() end
        end)
    end
    self:Refresh()
end)

-- What we saw, kept in the saved settings so a failure in game can be read
-- afterwards (ForeverUIDB.dispelDiag, newest last, 40 lines).
function m:Note(line)
    if not ns.db then return end
    ns.db.dispelDiag = ns.db.dispelDiag or {}
    local list = ns.db.dispelDiag
    if list[#list] == line then return end
    list[#list + 1] = line
    while #list > 40 do table.remove(list, 1) end
end

function m:Curable(unit)
    local found, hidden, count = scan(unit)
    local learned = self.spells or {}
    self.filterBad = self.filterBad or {}
    local readable
    for _, kind in ipairs(TYPES) do
        if found[kind] and learned[kind] then readable = kind; break end
    end
    if readable or not next(learned) then return readable, readable and COLOR[readable] end
    local combat = inCombat()
    local counts = {}
    for i, filter in ipairs(FILTERS) do counts[i] = countWith(unit, filter) end
    if combat or hidden then
        -- Can't trust what we read: let the client's filters say.
        local hit
        for i, filter in ipairs(FILTERS) do
            if not self.filterBad[filter] and counts[i] and counts[i] > 0 then hit = filter; break end
        end
        if hit then
            local t = GetTime and GetTime() or 0
            self:Note(string.format("%.0f %s combat=%s debuffs=%d hidden=%s %s=%s %s=%s -> %s",
                ns.Secret(t) and 0 or t, unit, tostring(combat), count, tostring(hidden),
                "player", tostring(counts[1]), "raid", tostring(counts[2]), hit and "DISPEL" or "nothing"))
        end
        if hit then return "Debuff", COLOR.Curse end
        return nil
    end
    -- Out of combat, everything readable: nothing here is yours to cure, so
    -- a filter that returns something is wrong on this client.
    for i, filter in ipairs(FILTERS) do
        if not self.filterBad[filter] and (counts[i] == nil or counts[i] > 0) then
            self.filterBad[filter] = true
            local kinds = {}
            for kind in pairs(found) do kinds[#kinds + 1] = kind end
            self:Note(string.format("dropped %s: %s on %s (types: %s)", filter,
                counts[i] == nil and "errored" or (counts[i] .. " hits"), unit, table.concat(kinds, ",")))
        end
    end
    return nil
end

function m:Scan(unit)
    return (scan(unit))
end

-- The alert sound, at most once a second, whichever path saw the debuff.
function m:Alert()
    if not (self.holder and self.holder:IsShown() and ns.Opt("dispelSound") and type(PlaySoundFile) == "function") then
        return
    end
    local now = GetTime and GetTime()
    if not ns.Secret(now) and type(now) == "number" and (not self.lastAlert or now - self.lastAlert >= 1) then
        self.lastAlert = now
        -- Master, not SFX: in a busy fight the effects channel can drop a
        -- sound when it runs out of voices.
        pcall(PlaySoundFile, ALERT, "Master")
    end
end

-- The sound rings when the purple square appears (2026-12-01: "the sound
-- doesnt sync up when the decurse goes purple"). It used to ring when the
-- square's pulse started, but the pulse loops forever, so after the first
-- debuff it never started again and later debuffs were silent until the
-- out-of-combat check caught up. Hiding stops the pulse so it restarts too.
function m:WireNativeAlert(button, ag)
    button:HookScript("OnShow", function()
        if ag and ag.Stop then ag:Stop(); ag:Play() end
        self:Alert()
    end)
    button:HookScript("OnHide", function()
        if ag and ag.Stop then ag:Stop() end
    end)
end

----------------------------------------------------------------------
-- In combat (2026-12-01: "decursive still doesnt go purple or make sound
-- till I get out of combat"). The log showed this client refuses every
-- aura lookup from addons in combat, filters included. Blizzard's own aura
-- container still works: it's told the unit and the filter "HARMFUL|RAID"
-- (debuffs you can dispel) and shows its button itself, in combat too. Each
-- square gets one, drawn as a pulsing purple square over it; the alert
-- sound rides on the animation Blizzard plays when that button appears.
----------------------------------------------------------------------

-- A bright yellow outline around a square that has something to dispel
-- (2026-12-01: "add like a bright yellow outline highlight to make it stand
-- out more"): 2 px, half outside the square, steady (only the fill pulses).
local OUTLINE = { 1, 0.92, 0.1, 1 }
local function addOutline(frame, owner)
    owner = owner or frame
    local edges = {}
    local function edge(p1, p2, w, h)
        local t = owner:CreateTexture(nil, "OVERLAY", nil, 7)
        t:SetColorTexture(OUTLINE[1], OUTLINE[2], OUTLINE[3], OUTLINE[4])
        t:SetPoint(p1[1], frame, p1[2], p1[3], p1[4])
        t:SetPoint(p2[1], frame, p2[2], p2[3], p2[4])
        if w then t:SetWidth(w) end
        if h then t:SetHeight(h) end
        edges[#edges + 1] = t
    end
    edge({ "TOPLEFT", "TOPLEFT", -1, 1 }, { "TOPRIGHT", "TOPRIGHT", 1, 1 }, nil, 2)
    edge({ "BOTTOMLEFT", "BOTTOMLEFT", -1, -1 }, { "BOTTOMRIGHT", "BOTTOMRIGHT", 1, -1 }, nil, 2)
    edge({ "TOPLEFT", "TOPLEFT", -1, 1 }, { "BOTTOMLEFT", "BOTTOMLEFT", -1, -1 }, 2, nil)
    edge({ "TOPRIGHT", "TOPRIGHT", 1, 1 }, { "BOTTOMRIGHT", "BOTTOMRIGHT", 1, -1 }, 2, nil)
    return {
        SetShown = function(_, on) for _, t in ipairs(edges) do t:SetShown(on and true or false) end end,
        edges = edges,
    }
end
m.AddOutline = addOutline

local NATIVE_FILTER = "HARMFUL|RAID"

function m:NativeReady()
    if self.nativeReady ~= nil then return self.nativeReady end
    if inCombat() then return false end
    self.nativeReady = false
    if not (C_XMLUtil and type(C_XMLUtil.GetTemplateInfo) == "function") then return false end
    local ok, info = pcall(C_XMLUtil.GetTemplateInfo, "CustomAuraContainerTemplate")
    if not (ok and info) and C_AddOns and type(C_AddOns.LoadAddOn) == "function" then
        pcall(C_AddOns.LoadAddOn, "Blizzard_AuraContainer")
        ok, info = pcall(C_XMLUtil.GetTemplateInfo, "CustomAuraContainerTemplate")
    end
    self.nativeReady = (ok and info) and true or false
    if not self.nativeReady then self:Note("native: no aura container template on this client") end
    return self.nativeReady
end

function m:AddNative(r, parent)
    if r.native ~= nil or inCombat() or not self:NativeReady() then return end
    r.native = false
    local ok, c = pcall(CreateFrame, "AuraContainer", nil, parent, "CustomAuraContainerTemplate")
    if not ok or not c then
        self:Note("native: container failed: " .. tostring(c))
        return
    end
    pcall(c.EnableMouse, c, false)
    if c.SetAuraProcessingPolicy and CustomAuraContainerAuraProcessingPolicy then
        pcall(c.SetAuraProcessingPolicy, c, CustomAuraContainerAuraProcessingPolicy.None)
    end
    c:SetAllPoints(r)
    c:SetFrameLevel(r:GetFrameLevel() + 3)
    local mod = self
    local okSlot, err = pcall(c.AddAuraSlot, c, "Dispel", NATIVE_FILTER, {
        initializeFrame = function(button)
            button:EnableMouse(false)
            button:SetAllPoints(c)
            local t = button:CreateTexture(nil, "OVERLAY", nil, 7)
            t:SetAllPoints(button)
            t:SetColorTexture(0.56, 0.28, 0.76, 0.95)
            -- Shown and hidden with the button itself, in combat too.
            button.fuiOutline = addOutline(button)
            local ag = t:CreateAnimationGroup()
            ag:SetLooping("BOUNCE")
            local a = ag:CreateAnimation("Alpha")
            a:SetFromAlpha(1)
            a:SetToAlpha(0.35)
            a:SetDuration(0.6)
            ag:SetScript("OnPlay", function()
                if not mod.nativeHeard then
                    mod.nativeHeard = true
                    mod:Note("native: alert fired (" .. tostring(r.unit) .. ")")
                end
            end)
            mod:WireNativeAlert(button, ag)
            if button.AddAuraShownAnimation then button:AddAuraShownAnimation(ag) else ag:Play() end
            if button:IsShown() then mod:Alert() end
            r.nativeButton = button
        end,
    })
    if not okSlot or not r.nativeButton then
        self:Note("native: slot failed: " .. tostring(err))
        c:Hide()
        return
    end
    c:SetUnit(r.unit)
    if c.SetEnabled then c:SetEnabled(true) end
    c:Show()
    if c.UpdateAllAuras then pcall(c.UpdateAllAuras, c) end
    r.native = c
    if not self.nativeNoted then
        self.nativeNoted = true
        self:Note("native: dispel containers on")
    end
end

-- The native squares follow party or raid like the secure ones (plain
-- frames, so this works in combat too).
function m:UpdateVis()
    if not self.partyVis then return end
    local raid = IsInRaid and IsInRaid() and true or false
    self.partyVis:SetShown(not raid)
    self.raidVis:SetShown(raid)
end


local function row(parent, unit, column, line)
    local r = CreateFrame("Button", nil, parent, "SecureActionButtonTemplate")
    r:SetSize(10, 10)
    r:SetPoint("TOPLEFT", parent, "TOPLEFT", column * 12, -line * 12)
    r:SetAttribute("unit", unit)
    r:SetAttribute("useOnKeyDown", false)
    r:RegisterForClicks("AnyUp")
    RegisterUnitWatch(r)
    ns.Panel(r, { alpha = 0.8, edge = 0.7 })
    r.icon = r:CreateTexture(nil, "ARTWORK")
    r.icon:SetPoint("TOPLEFT", 1, -1)
    r.icon:SetPoint("BOTTOMRIGHT", -1, 1)
    -- Only the visual overlay pulses; the secure target and spell attributes
    -- stay fixed throughout combat.
    r.flash = r:CreateTexture(nil, "OVERLAY")
    r.flash:SetPoint("TOPLEFT", r.icon, "TOPLEFT")
    r.flash:SetPoint("BOTTOMRIGHT", r.icon, "BOTTOMRIGHT")
    r.flash:SetColorTexture(0.87, 0.55, 1, 0.65)
    r.flash:Hide()
    r.outline = addOutline(r)
    r.outline:SetShown(false)
    r.hover = r:CreateTexture(nil, "HIGHLIGHT")
    r.hover:SetPoint("TOPLEFT", 1, -1)
    r.hover:SetPoint("BOTTOMRIGHT", -1, 1)
    r.hover:SetColorTexture(1, 0.85, 0.48, 0.12)
    r.unit = unit
    r.column, r.line = column, line
    r:SetScript("OnEnter", function(self)
        GameTooltip:SetOwner(self, "ANCHOR_TOP")
        local name = UnitName(self.unit)
        GameTooltip:SetText(not ns.Secret(name) and name or self.unit, 1, 0.82, 0)
        if self.activeKind == "Debuff" then
            GameTooltip:AddLine("Has a debuff you can dispel", 1, 1, 1)
        elseif self.activeKind then
            GameTooltip:AddLine("Can dispel: " .. self.activeKind, 1, 1, 1)
        end
        if not self.actions or #self.actions == 0 then
            GameTooltip:AddLine("No supported dispel spell available on this character.", 0.7, 0.7, 0.7, true)
        end
        for i, spell in ipairs(self.actions or {}) do
            GameTooltip:AddLine(({ "Left click: ", "Right click: ", "Middle click: ", "Button 4: " })[i] .. spell, 1, 1, 1)
        end
        GameTooltip:Show()
    end)
    r:SetScript("OnLeave", function() GameTooltip:Hide() end)
    return r
end

-- Keep five equal squares in a compact row above the portrait and healing bar.
-- Raid members use additional rows; unit watches hide unoccupied squares.
function m:ApplyLayout()
    if not self.holder or (InCombatLockdown and InCombatLockdown()) then return end
    local width = math.max(100, math.min(200, tonumber(ns.Opt("healWidth")) or 120))
    local height = math.max(22, math.min(40, tonumber(ns.Opt("healHeight")) or 25))
    local span = width + math.min(28, height) + 3
    local size = math.min(18, math.floor((span - 16) / 5))
    local step = size + 4
    local lines = IsInRaid and IsInRaid() and 8 or 1
    self.holder:SetSize(5 * size + 4 * 4, lines * size + (lines - 1) * 4)
    local healing = ns.modules.healing
    local scale = healing and healing.holder and healing.holder:GetScale() or 1
    self.holder:SetScale(scale)
    for _, r in ipairs(self.rows) do
        r:SetSize(size, size)
        r:ClearAllPoints()
        r:SetPoint("TOPLEFT", r:GetParent(), "TOPLEFT", r.column * step, -r.line * step)
    end
end

function m:AttachHealing()
    if not self.holder or (InCombatLockdown and InCombatLockdown()) then return end
    if ns.db.pos and ns.db.pos.dispel then return end
    local healing = ns.modules.healing
    local portrait = healing and healing.rows and healing.rows[1] and healing.rows[1].portraitButton
    if portrait then
        self.holder:ClearAllPoints()
        self.holder:SetPoint("BOTTOMLEFT", portrait, "TOPLEFT", 0, 4)
    end
end

function m:Build()
    if self.holder or type(RegisterUnitWatch) ~= "function" or type(RegisterStateDriver) ~= "function" then return end
    local f = CreateFrame("Frame", "ForeverUIDispel", UIParent)
    f:SetSize(38, 26)
    ns.Panel(f, { noBg = true, edge = 0 })
    ns.Place(f, "dispel", "Dispels", { "CENTER", "CENTER", -320, 120 }, nil, { noResize = true }) -- sized with the healing frames
    self.holder = f
    f:SetScript("OnUpdate", function(_, elapsed) self:UpdateFlash(elapsed) end)
    local party = CreateFrame("Frame", nil, f, "SecureHandlerStateTemplate")
    party:SetPoint("TOPLEFT", f, "TOPLEFT", 0, 0)
    party:SetSize(1, 1)
    local raid = CreateFrame("Frame", nil, f, "SecureHandlerStateTemplate")
    raid:SetPoint("TOPLEFT", f, "TOPLEFT", 0, 0)
    raid:SetSize(1, 1)
    RegisterStateDriver(party, "visibility", "[group:raid] hide; show")
    RegisterStateDriver(raid, "visibility", "[group:raid] show; hide")
    for i = 0, 4 do
        self.rows[#self.rows + 1] = row(party, i == 0 and "player" or "party" .. i, i, 0)
    end
    for i = 1, 40 do
        local r = row(raid, "raid" .. i, (i - 1) % 5, math.floor((i - 1) / 5))
        r.inRaid = true
        self.rows[#self.rows + 1] = r
    end
    self.partyVis = CreateFrame("Frame", nil, f)
    self.partyVis:SetAllPoints(f)
    self.raidVis = CreateFrame("Frame", nil, f)
    self.raidVis:SetAllPoints(f)
    if not ns.db.compactDispelV1 then ns.db.opts.healDispelButtons = false; ns.db.compactDispelV1 = true end
    self:AttachHealing()
end

function m:UpdateAuras(unit)
    local newlyCurable = false
    for _, r in ipairs(self.rows) do
        if not unit or unit == r.unit then
            local kind = self:Curable(r.unit)
            if kind and kind ~= r.activeKind then newlyCurable = true end
            r.activeKind = kind
            r.icon:SetColorTexture(0.56, 0.28, 0.76, kind and 0.85 or 0)
            r.flash:SetShown(kind ~= nil)
            if r.outline then r.outline:SetShown(kind ~= nil) end
        end
    end
    self.hasCurable = false
    for _, r in ipairs(self.rows) do if r.activeKind then self.hasCurable = true; break end end
    if newlyCurable then self:Alert() end
end

function m:UpdateFlash(elapsed)
    if not self.hasCurable then return end
    self.flashTime = ((self.flashTime or 0) + (elapsed or 0)) % 1.2
    local opacity = 0.12 + 0.78 * (0.5 + 0.5 * math.sin(self.flashTime * 2 * math.pi / 1.2))
    for _, r in ipairs(self.rows) do
        if r.activeKind then r.flash:SetAlpha(opacity) end
    end
end

function m:Refresh()
    self:UpdateVis()
    if InCombatLockdown and InCombatLockdown() then
        self:UpdateAuras()
        return
    end
    local spells = available()
    self.spells = spells
    self:Build()
    if not self.holder then return end
    self:ApplyLayout()
    for _, r in ipairs(self.rows) do
        local actions, seen = {}, {}
        for _, kind in ipairs(TYPES) do
            local name = spells[kind]
            if name and not seen[name] then actions[#actions + 1] = name; seen[name] = true end
        end
        r.actions = actions
        for i = 1, 4 do
            local name = actions[i]
            r:SetAttribute("type" .. i, name and "spell" or nil)
            r:SetAttribute("spell" .. i, name)
        end
    end
    local key = characterKey()
    local hidden = key and ns.db.dispelHidden and ns.db.dispelHidden[key]
    self.holder:SetShown(not hidden)
    for _, r in ipairs(self.rows) do
        self:AddNative(r, r.inRaid and self.raidVis or self.partyVis)
    end
    self:UpdateVis()
    self:UpdateAuras()
end

function m:Toggle()
    if InCombatLockdown and InCombatLockdown() then ns.Print("show or hide the dispel panel after combat."); return false end
    local key = characterKey()
    if not key then ns.Print("could not identify this character yet."); return false end
    ns.db.dispelHidden = ns.db.dispelHidden or {}
    local hidden = not ns.db.dispelHidden[key]
    ns.db.dispelHidden[key] = hidden or nil
    self:Refresh()
    ns.Print(hidden and "dispel panel hidden." or "dispel panel shown.")
    return true
end
