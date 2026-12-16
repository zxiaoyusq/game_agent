local storage_helper = require("modules.save_data.storages.storage_helper")
local local_storage = require("modules.save_data.storages.storage")

local M = {}

local key_storages = {}

local find_storages = {}
local save_storages = {}
local all_storages = {}
local is_loaded = false
local use_encode = false

---Find all storages and add it to `all_storages` table. Exclude repeated storages.
---@param storages table
local function set_all_storages(storages)
    for i, storage in ipairs(storages) do
        if not key_storages[storage] then -- checks for alrady added storages
            key_storages[storage] = storage
            if storage.use_encode() then
                use_encode = true
            end
            table.insert(all_storages, storage)
        end
    end
end

---Create save_data tables for all storages
---@param name string key for name
function M.add_key(name)
    local_storage.add_key(name)
    for i, storage in ipairs(all_storages) do
        storage.add_key(name)
    end
end

---Initializes manager
---@param f_storages table array of storages that will be used to find data
---@param s_storages table array of storages that will be used to save data
---@param folder string folder name.
---@param file_prefix string prefix for name
---@param callback function function called after execution.
function M.init(f_storages, s_storages, folder, file_prefix, callback)
    is_loaded = false
    find_storages = f_storages
    save_storages = s_storages
    set_all_storages(find_storages)
    set_all_storages(save_storages)
    local count = #all_storages
    if count ~= 0 then
        for i, storage in ipairs(all_storages) do
            storage.init(folder, file_prefix, function()
                count = count - 1
                if count == 0 then
                    storage_helper.async_handle(callback)
                end
            end)
        end
    else
        storage_helper.async_handle(callback)
    end
end

---Adds storage to `save_storages`
---@param storage any
function M.add_save_storage(storage)
    local exist = false
    for _, value in ipairs(save_storages) do
        if value == storage then
            exist = true
            break
        end
    end
    if not exist then
        table.insert(save_storages, storage)
        set_all_storages(save_storages)
    end
end

---Saves data locally.
---@param name string data key
---@param value any data value
function M.set(name, value)
    local_storage.set(name, value)
end

---Saves data to external storage.
---Returns boolean indicating if the table could be saved or not.
---Uses `save` storages.
---@param name string data key
---@param value any|nil data value
---@param ignore_list table|nil storages to be ignored
---@return boolean success
function M.save(name, value, ignore_list)
    if value then
        local_storage.set(name, value)
    end
    local general_result = false
    local result
    local data = local_storage.get(name, use_encode)
    for i, storage in ipairs(save_storages) do
        if not ignore_list or not ignore_list[storage] then
            result = storage.save(data)
            if not result then
                general_result = true
            end
        end
    end
    return general_result
end

---Set verbose mode for all storages
---@param value hash Default `verbose.V_ERROR`
function M.set_verbose_mode(value)
    for i, storage in ipairs(all_storages) do
        storage.set_verbose_mode(value)
    end
end

---Set pprint mode for all storages
---@param value boolean Default `false`.
function M.set_pprint_mode(value)
    for i, storage in ipairs(all_storages) do
        storage.set_pprint_mode(value)
    end
end

---Saves all stored data.
---Uses `save` storages.
function M.save_all()
    local save_data = local_storage.get_all_data(use_encode)
    for i, storage in ipairs(save_storages) do
        storage.save_all(save_data)
    end
end

---Clears all data from external storage.
---Uses all `find` storages.
function M.clear_all()
    local_storage.clear_all()
    for i, storage in ipairs(all_storages) do
        storage.clear_all()
    end
end

---Returns the local value if exist.
---@param name string data key
---@return any value
function M.get(name)
    if name == "" then
        print("SAVE MANAGER: the `name` cannot be empty.")
        return nil
    end
    if not is_loaded then
        print("SAVE MANAGER: Please load the data before get it.")
        return nil
    end
    local data = local_storage.get(name)
    if not data.value then
        print("SAVE MANAGER: Data not found: ", name)
    end
    return data.value
end

---Loads all data for added keys from external storage.
---@param callback function function called after execution. The response contains all available data from all storages.
function M.load(callback)
    if #find_storages == 0 then
        is_loaded = true
        storage_helper.handle(callback, {})
    end
    local counter = #find_storages
    local all_data = {}
    for i, storage in ipairs(find_storages) do
        storage.load(function(result, data)
            counter = counter - 1
            if data and next(data) then
                local save_data = {name = storage.NAME, data = data}
                table.insert(all_data, save_data)
                save_data.index = #all_data
            end
            if counter <= 0 then
                is_loaded = true
                storage_helper.handle(callback, all_data)
            end
        end)
    end
end

return M
