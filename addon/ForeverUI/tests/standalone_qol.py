"""Test trainer, reward and camera decisions without the OneForAll addon."""
from pathlib import Path
from lupa.lua51 import LuaRuntime

root = Path(__file__).resolve().parents[1]
lua = LuaRuntime(unpack_returned_tuples=True)
lua.execute('''
events = {}; opts = {}
ns = { db = {}, IndependentReference = {TRAINER_SPELLS = {[1]={
    {1,11,"Strike",1,0,false,111}, {4,12,"Strike",2,0,false,112},
    {8,13,"Strike",3,0,false,113}, {2,14,"Racial",1,2,false,114},
    {4,15,"Quest spell",0,0,false,115,"class quest"}}, [8]={{2,21,"Fireball",1,1,false,121}}}} }
ns.Secret = function() return false end
ns.Opt = function(k) return opts[k] end
ns.On = function(name,fn) events[name]=fn end
ns.WhenSafe = function(fn) fn() end
UnitClass = function() return "Warrior", "WARRIOR", 1 end
UnitRace = function() return "Human", "Human", 1 end
UnitLevel = function() return 5 end
IsPlayerSpell = function(id) return id == 12 end
GetActionInfo = function(slot) if slot == 1 then return "spell",11 elseif slot == 2 then return "macro",11 end end
local cvars={cameraDistanceMaxZoomFactor="1.9", outlineModeShowLootEffectWhenDisabled="0"}
C_CVar={GetCVar=function(k) return cvars[k] end, SetCVar=function(k,v) cvars[k]=tostring(v); return true end}
getCamera = function() return cvars.cameraDistanceMaxZoomFactor end
setCamera = function(v) cvars.cameraDistanceMaxZoomFactor=v end
getSparkles = function() return cvars.outlineModeShowLootEffectWhenDisabled end
C_Item={GetItemInfo=function(id) if id==1 then return nil,nil,nil,nil,nil,nil,nil,nil,nil,nil,8 elseif id==2 then return nil,nil,nil,nil,nil,nil,nil,nil,nil,nil,20 end end}
GetQuestItemLink = function(_,id) return id end
GetQuestItemInfo = function(_,id) return "name",nil,id==1 and 3 or 1 end
local function button(id)
  return {type="choice", IsShown=function() return true end, GetID=function() return id end,
    CreateTexture=function() return { SetSize=function() end, SetTexture=function() end, SetPoint=function() end,
      Show=function(self) self.visible=true end, Hide=function(self) self.visible=false end } end}
end
QuestInfoRewardsFrame={RewardButtons={button(1),button(2)}}
''')
run = lua.eval('function(s,n) local f,e=loadstring(s); assert(f,e); return f("ForeverUI",n) end')
run((root / 'QualityOfLife.lua').read_text(encoding='utf-8'), lua.globals().ns)
lua.execute('''
opts.qolQuestVendor=true; ns.MarkQuestRewards()
assert(QuestInfoRewardsFrame.RewardButtons[1].fuiVendorCoin.visible, "include stack count in vendor value")
assert(not QuestInfoRewardsFrame.RewardButtons[2].fuiVendorCoin, "do not mark the lower-value choice")
C_Item.GetItemInfo=function(id) if id==1 then return nil,nil,nil,nil,nil,nil,nil,nil,nil,nil,8 end end
ns.MarkQuestRewards()
assert(not QuestInfoRewardsFrame.RewardButtons[1].fuiVendorCoin.visible, "hide recommendations until every price is available")
opts.qolCameraZoom=true; ns.ApplyCameraZoom()
assert(getCamera()=="4", "extend the camera distance")
opts.qolCameraZoom=false; ns.ApplyCameraZoom()
assert(getCamera()=="1.9", "restore the previous camera value")
opts.qolCameraZoom=true; ns.ApplyCameraZoom(); setCamera("3")
opts.qolCameraZoom=false; ns.ApplyCameraZoom()
assert(getCamera()=="3", "do not overwrite a later user change")
opts.qolQuestSparkles=true; ns.ApplyQuestSparkles()
assert(getSparkles()=="1", "enable the native quest loot glow")
opts.qolQuestSparkles=false; ns.Print=function() end; ns.ApplyQuestSparkles()
assert(getSparkles()=="0", "restore the previous quest loot glow setting")
''')
print('Reward values and reversible camera setting passed')
