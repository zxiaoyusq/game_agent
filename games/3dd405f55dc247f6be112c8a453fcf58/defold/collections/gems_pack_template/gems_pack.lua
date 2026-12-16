local M = {}

local monarch = require "monarch.monarch"
local msgs = require "modules.msgs"

local ANIMATE_ROTATION = vmath.vector3(0, 0, 20)
local TIME = 5

local function on_btn_gems(self)
  local pos = gui.get_position(self.gems_pack)
  pos.y = pos.y + 250
  gui.animate(self.gems_pack, gui.PROP_POSITION, pos, gui.EASING_INBACK, 0.5)
  monarch.show(msgs.POPUP_REWARDED_VIDEO, nil, {once = true})
end

function M.hide(self)
  gui.set_enabled(self.gems_pack, false)
end

function M.show(self)
  gui.set_enabled(self.gems_pack, true)
  gui.play_particlefx(self.fx_shine)
  gui.animate(self.gems_pack, gui.PROP_ROTATION, ANIMATE_ROTATION,
  gui.EASING_INOUTSINE, TIME, 0, nil, gui.PLAYBACK_LOOP_PINGPONG)
end

function M.init(self, name)
  name = name or "gems_pack/"
  self.btn_gems = self.ui_factory:new_button(name.."gems", on_btn_gems)
  self.gems_pack = gui.get_node(name.."container")
  self.fx_shine = gui.get_node(name.."shine")
  M.hide(self)
end

return M
