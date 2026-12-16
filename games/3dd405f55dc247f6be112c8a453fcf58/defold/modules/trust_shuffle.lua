local M = {}

local monarch = require "monarch.monarch"
local msgs = require "modules.msgs"

local PROP_ALPHA = hash("color")
local TINT_SHOW = vmath.vector4(1, 1, 1, 1)
local TINT_HIDE = vmath.vector4(1, 1, 1, 0)

function M.init(self)
    self.ui_factory:new_button("btn_look", M.hide)
    self.txt_continue = self.ui_factory:new_text_field("txt_tap_to_continue")
    gui.set_enabled(self.txt_continue.node, false)
end

function M.hide(self)
    msg.post(msgs.PATH_MONEY_BAR,  monarch.TRANSITION.SHOW_OUT)
    -- msg.post(msgs.P_S_GAME_UI, msgs.C_PAUSE_TIMER, {is_timer_on = false})
    gui.set_enabled(self.txt_continue.node, true)
    gui.set_color(self.txt_continue.node, TINT_HIDE)
    gui.animate(self.txt_continue.node, PROP_ALPHA, TINT_SHOW, gui.EASING_LINEAR, 0.4, 0, 
    function()
        self.screen_hidden = true
    end)
    self.transition.handle(monarch.TRANSITION.SHOW_OUT)
end

function M.show(self)
    msg.post(msgs.PATH_MONEY_BAR,  monarch.TRANSITION.SHOW_IN)
    self.screen_hidden = false
    gui.animate(self.txt_continue.node, PROP_ALPHA, TINT_HIDE, gui.EASING_LINEAR, 0.4, 0, 
    function()
        gui.set_enabled(self.txt_continue.node, false)
        -- msg.post(msgs.P_S_GAME_UI, msgs.C_PAUSE_TIMER, {is_timer_on = true})
    end)
    self.transition.handle(monarch.TRANSITION.SHOW_IN)
end

function M.on_click(self, action)
    if self.screen_hidden and action.pressed then
        M.show(self)
        return true
    end
    return false
end

return M