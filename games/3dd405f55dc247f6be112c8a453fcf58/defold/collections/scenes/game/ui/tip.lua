local M = {}
local ui_animate = require "modules.ui.ui_animate"

function M.on_btn_tip(self, tip)
	local delay = 0
	if not tip.n_tip_enabled then
		delay = 3
		tip.n_tip_enabled = true
		gui.set_enabled(tip.node, true)
		gui.set_color(tip.node, ui_animate.TINT_HIDE)
		ui_animate.alpha(tip, tip.node, 1)    
	end
	timer.delay(delay, false, function()
		tip.n_tip_enabled = false
		ui_animate:alpha(tip.node, 0, function()
			gui.set_enabled(tip.node, false)
		end)
	end)
end

function M.init(self, tip_node_name, text_node_name)
	local tip = {}
	tip.node = gui.get_node(tip_node_name)
	tip.text = self.ui_factory:new_text_field(text_node_name)
	gui.set_enabled(tip.node, false)
	return tip
end

return M