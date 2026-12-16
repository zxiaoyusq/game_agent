local M = {}

local user_data = require "modules.save_data.user_data"
local data = require "modules.data"
local get_data = require "modules.save_data.get_data"
local save = require "modules.save_data.save"
local time = require "modules.time"

local options = user_data.options

---Saves all keys
local function save_time()
    time.set_actual_time(options, "double_offer_time")
    save.options()
end

---Return remaining time data
---@return number
function M.get_remaining_time()
    return time.get_difference(options, "double_offer_time")
end

function M.apply(callback)
    save_time()
    if callback then
        callback()
    end
end

function M.try_to_start(chest_type)
    if chest_type == 2 or chest_type == 3 then
        local count = get_data.total_levels()
        if count > data.BALANCE.CONST.wins_for_double_reward then
            local difference = M.get_remaining_time()
            if difference >= data.BALANCE.CONST.double_reward_timer or difference < 0 then -- Uptime fix
                return true
            end
        end
    end
    return false
end

return M
