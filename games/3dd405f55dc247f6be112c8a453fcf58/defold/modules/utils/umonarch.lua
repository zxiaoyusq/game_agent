local monarch = require("monarch.monarch")

local M = {}

function M.get_and_clean_data(scene_name)
    local monarch_data = {}
    if monarch.screen_exists(scene_name) then
        local ext_data = monarch.data(scene_name) or {}
        if type(ext_data) == "table" then
            for key, value in pairs(ext_data) do
                monarch_data[key] = value
                ext_data[key] = nil
            end
        end
    end
    return monarch_data
end

return M
