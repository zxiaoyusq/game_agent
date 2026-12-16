local utable = require("modules.utils.utable")

local M = {}

function M.init(is_debug)
end

function M.post(event, params)
    print("ANL DEBUG EVENT: " .. event .. " | params: " .. utable.tostring(params, " "))
end

function M.screen(screen)
    print("ANL DEBUG SCREEN: " .. screen)
end

return M
