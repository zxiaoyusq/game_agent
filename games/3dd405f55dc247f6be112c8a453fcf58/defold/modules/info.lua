local msgs = require("modules.msgs")
local monarch = require("monarch.monarch")

local M = {}

M.is_blocked = false

---Show info popup
---@param popup_data table data for info popup
function M.show(popup_data)
    if not M.is_blocked then
        monarch.show(msgs.POPUP_INFO, nil, popup_data)
    end
end

---Disable popup display
function M.block()
    M.is_blocked = true
end

---Enable popup display
function M.unblock()
    M.is_blocked = false
end

return M
