local sentry = require("sentinel.sentry")
local debug_events = require("modules.debug.debug_events")
local monarch = require("monarch.monarch")

local M = {}

M.soft_handler = nil

---Add screen event with help data
---@param screen hash
---@param event_name string screen state name
---@param event_value string screen state value
local function add_scene_breadcrumb(screen, event_name, event_value)
    M.add_breadcrumb("screen",
        "screen: " .. tostring(debug_events.SCREEN_NAMES[screen]) .. ": " .. tostring(event_name) .. ": " .. tostring(event_value))
end

local function on_soft_crash(error_src)
    if M.soft_handler then
        local string = "Source: " .. tostring(error_src.source) .. ";\n Message: " .. tostring(error_src.message) .. ";\n Traceback: " ..
                           tostring(error_src.traceback)
        M.soft_handler(error_src, string)
    end
end

---Init log
function M.init()
    if not sys.get_engine_info().is_debug then
        sentry.init({
            dsn = sys.get_config("sentinel.sentry_dsn"),
            debug = sys.get_engine_info().is_debug,
            release = sys.get_config("sentinel.sentry_release") .. "@" .. sys.get_config("project.version"),
            on_soft_crash = on_soft_crash
        })
    end
end

---Add breadcrumb to log
---@param category string
---@param message string
function M.add_breadcrumb(category, message)
    sentry.add_breadcrumb({category = category, message = message})
end

---Add screen state to log
---@param screen hash
---@param message_id hash
---@param message hash
---@param sender hash
function M.log_screen(screen, message_id, message, sender)
    if debug_events.TRANSITION_NAMES[message_id] ~= nil then
        add_scene_breadcrumb(screen, "start", debug_events.TRANSITION_NAMES[message_id])
    elseif message_id == monarch.TRANSITION.DONE then
        add_scene_breadcrumb(screen, "complete", debug_events.TRANSITION_NAMES[message.transition])
    end
end

---Send log to sentry
---@param data table
function M.send_log(data)
    if sentry.config and data then
        sentry.capture_message(data)
        if M.soft_handler then
            M.soft_handler({}, data.message)
        end
    end
end

return M
