local app = require("ludobits.m.app")

local M = {}

local last_time = 0

---Initialize 
function M.init()
    if html5 then
        last_time = socket.gettime()
        -- app.window.add_listener(function(_self, event, message)
        --     if event == window.WINDOW_EVENT_FOCUS_GAINED then
        --         chrono.sync_time()
        --     end
        -- end)
    end
end

---Updates chrono
---@param dt number delta time
function M.update(dt)
    if html5 then
        local dt_actual = socket.gettime() - last_time
        ---Sometimes time_now can be nil. I don't know why. Maybe, the server returning the wrong value.
        -- if chrono.time_now == nil then
        --     chrono.time_now = last_time
        -- end
        last_time = socket.gettime()
        -- chrono.update(dt_actual)
    end
end

---Returns difference between current value and last saved value
---@param name string key for data
---@return number
function M.get_difference(object, name)
    local normal = object[name]
    local cpu = object[name .. "_cpu"]
    local difference = 0
    if uptime then
        difference = uptime.get() - cpu + 1
    elseif html5 then
        -- chrono.sync_time()
        -- difference = math.floor(chrono.get_time()) - cpu + 1
    end
    if difference <= 0 then
        difference = os.time() - normal + 1
    end
    return difference
end

---Sets external data to local storage
---@param name string key for data
function M.set_actual_time(object, name)
    object[name] = os.time()
    if uptime then
        object[name .. "_cpu"] = uptime.get()
    elseif html5 then
        -- chrono.sync_time()
        -- object[name .. "_cpu"] = math.floor(chrono.get_time())
        -- object[name .. "_cpu"] = socket.gettime()
        object[name .. "_cpu"] = os.time()
    end
end

---Sets external data to local storageb
---@param object table data
---@param name string key for data
---@param plus number addition number
function M.set_plus_time(object, name, plus)
    object[name] = object[name] + plus - 1
    if uptime then
        object[name .. "_cpu"] = object[name .. "_cpu"] + plus - 1
    elseif html5 then
        object[name .. "_cpu"] = object[name .. "_cpu"] + plus - 1
    end
end

return M
