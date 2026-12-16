local M = {}

M.E = require("modules.analytics.events")

local systems = {}

---Initialize all analitic systems
function M.init()
    local is_debug = sys.get_engine_info().is_debug
    if #systems == 0 then
        pprint("ANALYTICS: No system specified")
    end
    for i, system in ipairs(systems) do
        system.init(is_debug)
    end
end

---Add analytic system
---@param anl any
function M.add(anl)
    table.insert(systems, anl)
end

---Send event with any params
---@param event hash
---@param params any
function M.post(event, params)
    for i, system in ipairs(systems) do
        system.post(event, params)
    end
end

---Send screen event
---@param screen any
function M.screen(screen)
    for i, system in ipairs(systems) do
        system.screen(screen)
    end
end

return M
