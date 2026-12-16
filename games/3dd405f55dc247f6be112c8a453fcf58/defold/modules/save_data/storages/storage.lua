local storage_helper = require("modules.save_data.storages.storage_helper")

---@class save_data
---@field key string
---@field value table
---@field encoded string

local M = {}

local items = {}

---Returns data. Checks the key. Creates a key if it doesn't exist.
---@param name string key for name
---@return save_data
local function get_item(name)
    if not items[name] then
        items[name] = {key = name, value = nil, encoded = nil}
    end
    return items[name]
end

---Create save_data tables. Save paths to files
---@param name string key for name
function M.add_key(name)
    get_item(name)
end

---Saves data locally
---@param name string data key
---@param value any data value
function M.set(name, value)
    if not name or name == "" then
        return
    end
    local data = get_item(name)
    data.value = value
end

---Clears all data
function M.clear_all()
    items = {}
end

---Returns the local value if exists.
---@param name string data key
---@param encode bool need to encrypt the data
---@return any value
function M.get(name, encode)
    if not name or name == "" then
        return nil
    end
    local data = get_item(name)
    if data.value and encode then
        data.encoded = storage_helper.encode(data.value)
    end
    return data
end

---Returns all save data
---@param encode bool need to encrypt the data
---@return table
function M.get_all_data(encode)
    local all_data = {}
    for key, item in pairs(items) do
        local data = {}
        data.key = item.key
        data.value = item.value
        if encode then
            data.encoded = storage_helper.encode(item.value)
        end
        table.insert(all_data, data)
    end
    return all_data
end

return M
