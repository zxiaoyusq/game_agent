local M = {}

local is_adblock_active = false
local current_message = 1
local max_message = 3
local PP_ADBLOCK = "txt_adblock_msg"

---Listens to adblock info message from js
---@param self userdata
---@param result boolean
local function adblock_listener(self, result)
    if result then
        is_adblock_active = true
    end
end

---Returns key for adblock info message
---@return string
function M.get_key()
    local key = PP_ADBLOCK .. current_message
    current_message = current_message + 1
    if current_message > max_message then
        current_message = 1
    end
    return key
end

---Check if the adblock is active
---@return boolean
function M.is_active()
    return is_adblock_active
end

---Finds adblocks
function M.detect()
    if adblockdetector then
        adblockdetector.detect(adblock_listener)
    end
end

return M
