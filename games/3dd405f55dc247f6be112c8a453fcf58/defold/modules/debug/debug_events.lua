local msgs = require("modules.msgs")
local monarch = require("monarch.monarch")

local M = {}

M.SCREEN_NAMES = {
    [msgs.SCREEN_GAME] = "game",
}

M.TRANSITION_NAMES = {
    [monarch.TRANSITION.SHOW_IN] = "show_in",
    [monarch.TRANSITION.SHOW_OUT] = "show_out",
    [monarch.TRANSITION.BACK_IN] = "back_in",
    [monarch.TRANSITION.BACK_OUT] = "back_out"
}

M.MONARCH_NAMES = {
    [monarch.FOCUS.GAINED] = "gained",
    [monarch.FOCUS.LOST] = "lost"
}

return M
