-- Smooth scrolling for the fixed-row lists (the settings window's).
-- Moved out of Encyclopedia.lua on 2026-12-09, when the Forever
-- Encyclopedia left the addon for the website: the settings list kept
-- using it.
--
-- Each list keeps its whole-row offset, so its render code is unchanged.
-- Its rows sit in a clipped strip that is shifted by the part of a row in
-- between, and every list builds one spare row below the visible ones so a
-- part-scrolled list has no gap at the bottom. A wheel notch glides one
-- row; the scroll bar moves pixel by pixel.
local _, ns = ...
local S = { lists = {} }
ns.Smooth = S

function S.List(name, spec)
    local pane, rows, step, top = spec.pane, spec.rows, spec.step, spec.top
    local s = { name = name, pane = pane, rows = rows, step = step, refresh = spec.refresh,
        pixel = 0, maxPixel = 0, maxOffset = 0, visible = #rows - 1 }
    local clip = CreateFrame("Frame", nil, pane)
    clip:SetPoint("TOPLEFT", pane, "TOPLEFT", 0, -top); clip:SetPoint("TOPRIGHT", pane, "TOPRIGHT", 0, -top)
    clip:SetHeight(s.visible * step)
    if clip.SetClipsChildren then clip:SetClipsChildren(true) end
    local content = CreateFrame("Frame", nil, clip); content:SetSize(1, 1)
    content:SetPoint("TOPLEFT", pane, "TOPLEFT", 0, 0)
    local function wheel(_, delta) S.Wheel(s, delta) end
    for _, row in ipairs(rows) do
        local point, relative, relativePoint, x, y = row:GetPoint(1)
        -- the short form SetPoint("TOPLEFT", x, y) may come back unexpanded
        if type(relative) == "number" then x, y, relativePoint = relative, relativePoint, point end
        row:SetParent(content); row:ClearAllPoints()
        row:SetPoint(point or "TOPLEFT", content, relativePoint or "TOPLEFT", x or 0, y or 0)
        if row.EnableMouseWheel then row:EnableMouseWheel(true); row:SetScript("OnMouseWheel", wheel) end
    end
    pane:EnableMouseWheel(true); pane:SetScript("OnMouseWheel", wheel)
    local glide = CreateFrame("Frame", nil, pane); glide:Hide()
    glide:SetScript("OnUpdate", function(_, elapsed) S.Step(s, elapsed) end)
    s.clip, s.content, s.glide, s.wheel = clip, content, glide, wheel
    s.scrollbar = ns.ListScrollbar(pane, function(value) S.Jump(s, value) end)
    pane.scrollbar = s.scrollbar
    S.lists[name] = s
    return s
end

-- Called by a list's render code with its clamped whole-row offset and its
-- item count. Returns the whole-row offset to draw and places the strip.
-- An offset set from outside (a filter, a new entry) moves the list there.
function S.Sync(s, offset, total, visible)
    if not s then return offset end
    local step = s.step
    visible = visible or (#s.rows - 1)
    s.visible = visible
    s.clip:SetHeight(math.max(1, visible * step))
    s.maxOffset = math.max(0, (tonumber(total) or 0) - visible - 1)
    s.maxPixel = math.max(0, (tonumber(total) or 0) - visible) * step
    offset = math.max(0, math.floor(tonumber(offset) or 0))
    if offset ~= s.shownOffset then s.pixel, s.target = offset * step, nil; s.glide:Hide() end
    s.pixel = math.max(0, math.min(s.pixel, s.maxPixel))
    if s.target then s.target = math.max(0, math.min(s.target, s.maxPixel)) end
    local whole = math.min(math.floor(s.pixel / step), s.maxOffset)
    s.shownOffset = whole
    S.Place(s, whole)
    return whole
end

function S.Place(s, whole)
    local shift = math.max(0, s.pixel - (whole or s.shownOffset or 0) * s.step)
    s.content:ClearAllPoints()
    s.content:SetPoint("TOPLEFT", s.pane, "TOPLEFT", 0, shift)
    ns.UpdateListScrollbar(s.scrollbar, math.floor(s.pixel + 0.5), math.floor(s.maxPixel + 0.5))
end

-- Only a new whole row needs the list drawn again; in between, the strip moves.
function S.Apply(s)
    local whole = math.min(math.floor(s.pixel / s.step), s.maxOffset)
    if whole ~= s.shownOffset then s.refresh() else S.Place(s, whole) end
end

function S.Step(s, elapsed)
    local target = s.target
    if not target then s.glide:Hide(); return end
    local diff = target - s.pixel
    if math.abs(diff) < 0.5 then s.pixel, s.target = target, nil; s.glide:Hide()
    else s.pixel = s.pixel + diff * math.min(1, (tonumber(elapsed) or 0) * 18) end
    S.Apply(s)
end

function S.Wheel(s, delta)
    s.target = math.max(0, math.min(s.maxPixel, (s.target or s.pixel) - (tonumber(delta) or 0) * s.step))
    s.glide:Show()
end

function S.Jump(s, value)
    s.pixel, s.target = math.max(0, math.min(s.maxPixel, tonumber(value) or 0)), nil
    s.glide:Hide()
    S.Apply(s)
end

-- lands every glide at once (the tests)
function S.Finish()
    for _, s in pairs(S.lists) do
        if s.target then s.pixel, s.target = s.target, nil; s.glide:Hide(); S.Apply(s) end
    end
end
