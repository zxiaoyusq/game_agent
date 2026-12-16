local M = {}

local v_leisure = require "modules.onet.view.modes.v_leisure"

function M.init(self)
  v_leisure.init(self)
  gui.set_enabled(self.ui_img_key.node, false)
  gui.set_enabled(self.ui_img_chest.node, false)
  gui.set_enabled(self.ui_img_gold.node, false)
  gui.set_enabled(self.fx_star_show, false)
  self.key_coef = 105
  self.chest_bar_coef = 105
  self.gold_bar_coef = 105
end

function M.on_message(self, message_id, message, sender)
  v_leisure.on_message(self, message_id, message, sender)
end

return M
