local M = {}

local cfg = require "modules.onet.config"
local user_data = require "modules.save_data.user_data"
local data = require "modules.data"
local get_data = require "modules.save_data.get_data"
local save = require "modules.save_data.save"
local monarch = require "monarch.monarch"
local msgs = require "modules.msgs"
local service = require "modules.services.service"

-- Checks callback available and calls it passing the result
---@param callback function function
---@param result any argument
local function handle(callback, result)
    if callback then
        callback(result)
    end
end

-- Shows own `msgs.POPUP_RATE_US` review.
---@param callback function function called after execution. The response contains `msgs.C_SUCCESS`.
---@param pause number delay in seconds.
function M.show_own(callback, pause)
    monarch.show(msgs.POPUP_RATE_US, nil, {pause = pause or 1.5})
    handle(callback, msgs.C_SUCCESS)
end

-- Checks `defreview` review and shows if it available
---@param callback function function called after execution. The response contains `msgs.C_SUCCESS` or `msgs.C_FAIL`.
function M.show_defreview(callback)
    if (defreview and defreview.isSupported()) then
        defreview.requestReview()
        handle(callback, msgs.C_SUCCESS)
    else
        handle(callback, msgs.C_FAIL)
    end
end

-- Checks `service` review and shows if it available
---@param callback function function called after execution. The response contains `msgs.C_SUCCESS` or `msgs.C_FAIL`.
function M.show_service(callback)
    service.request_review(function(success, err)
        handle(callback, success and msgs.C_SUCCESS or msgs.C_FAIL)
    end)
end

-- Checks `all` available variants of review and shows available review
function M.show_review()
    M.show_service(function(result)
        if result == msgs.C_FAIL then
            M.show_defreview(function(result)
                if result == msgs.C_FAIL then
                    M.show_own()
                end
            end)
        end
    end)
end

function M.go_to_the_store()
    sys.open_url(cfg.LINKS_RATE_US[sys.get_sys_info().system_name], {target = "_top"})
    user_data.options.rate_us = false
    save.options()
end

function M.is_need_to_show()
    local rate_us = data.BALANCE.CONST.rate_us
    if get_data.total_levels() >= rate_us[1] and user_data.stats.sessions >= rate_us[2] and user_data.options.rate_us then
        if not user_data.options.rate_us_counter or user_data.options.rate_us_counter > rate_us[3] then
            user_data.options.rate_us_counter = 0
            save.options()
            return true
        else
            user_data.options.rate_us_counter = user_data.options.rate_us_counter + 1
            save.options()
        end
    end
    return false
end

return M
