local storage_helper = require("modules.save_data.storages.storage_helper")
local verbose = require("modules.save_data.storages.verbose")

local M = {}

M.NAME = "LOCAL STORAGE"

local data_keys = {}
local save_folder_name, save_file_prefix

local verbose_data = verbose.create()

---Save data to localStorage
---@param field string
---@param value string
---@return boolean
local function set_item(field, value)
    if html5 then
        html5.run(string.format("localStorage.setItem(\"%s\", \"%s\");", field, value))
        return true
    end
    return false
end

---Load item data from local storage
---@param field string
---@return string|nil
local function get_item(field)
    if html5 then
        local data = html5.run(string.format("localStorage.getItem(\"%s\");", field))
        if data == "null" then
            return nil
        end
        return data
    end
    return nil
end

---Remove item from localStorage
---@param field string
---@return boolean
local function remove_item(field)
    if html5 then
        html5.run(string.format("localStorage.removeItem(\"%s\");", field))
        return true
    end
    return false
end

---Return data from local storage
---@param field string
---@return table
local function load(field)
    local value = get_item(field)
    if value then
        local data = storage_helper.decode(value)
        if data ~= nil then
            return data
        else
            error("Error while decode")
        end
    end
    return {}
end

---Print additional info
---@param mode hash the mod for which the data is intended
---@param name string storage name
---@param message string message
---@param ... any any other data
local function print_info(mode, name, message, ...)
    verbose.print_info(verbose_data, mode, name, message, ...)
end

---Returns external key. Creates a key if it doesn't exist.
---@param key string key for name
---@return string
local function get_key(key)
    if not data_keys[key] then
        data_keys[key] = sys.get_save_file(save_folder_name, M.get_external_key(key))
    end
    return data_keys[key]
end

---Loads data from external storage
---@param external_key string
---@return table
local function get_data(external_key)
    local loaded_data = load(external_key)
    if next(loaded_data) then
        print_info(verbose.V_SUCCESS_E, M.NAME, "Gamedata received. Key: " .. external_key, loaded_data)
        return loaded_data
    else
        print_info(verbose.V_SUCCESS_M, M.NAME, "Gamedata is empty. Key: " .. external_key)
        return {}
    end
end

---Set verbose mode
---@param value hash Default `verbose.V_ERROR`
function M.set_verbose_mode(value)
    verbose.set_verbose_mode(verbose_data, value)
end

---Show information via `pprint`. Default `print`.
---@param value boolean Default `false`.
function M.set_pprint_mode(value)
    verbose.set_pprint_mode(verbose_data, value)
end

---Returns the folder name
---@return string
function M.get_folder_name()
    return save_folder_name
end

---Returns the full name
---@param key string key for name
---@return string
function M.get_external_key(key)
    return save_file_prefix .. key
end

---Create external key.
---@param name string key for name
function M.add_key(name)
    get_key(name)
end

---Initializes storage
---@param folder string folder name.
---@param file_prefix string prefix for name
---@param callback function function called after execution.
function M.init(folder, file_prefix, callback)
    save_folder_name = folder
    save_file_prefix = file_prefix
    storage_helper.async_handle(callback)
end

---Saves data to storage. Returns boolean indicating if the table could be saved or not.
---@param data save_data data for save
---@return boolean success
function M.save(data)
    if not data.key or data.key == "" then
        return false
    end
    local key = get_key(data.key)
    local result = set_item(key, data.encoded)
    if not result then
        print_info(verbose.V_ERROR, M.NAME, "Gamedata not saved. Key: " .. data.key)
    else
        print_info(verbose.V_SUCCESS_S, M.NAME, "Gamedata is saved. Key: " .. data.key)
    end
    return result
end

---Saves all data to storage.
---@param all_data save_data[] data to save
---@return boolean success
function M.save_all(all_data)
    local result = true
    for i, data in ipairs(all_data) do
        if data.value then
            local key = get_key(data.key)
            local success = set_item(key, data.encoded)
            if not success then
                result = false
                print_info(verbose.V_ERROR, M.NAME, "Gamedata not saved. Key: " .. data.key)
            else
                print_info(verbose.V_SUCCESS_S, M.NAME, "Gamedata is saved. Key: " .. data.key)
            end
        end
    end
    return result
end

---Clears all data from external storage.
function M.clear_all()
    for key, external_key in pairs(data_keys) do
        local success = remove_item(external_key)
        if not success then
            print_info(verbose.V_ERROR, M.NAME, "Gamedata not cleared. Key: " .. key)
        else
            print_info(verbose.V_SUCCESS_S, M.NAME, "Gamedata is cleared. Key: " .. key)
        end
    end
    data_keys = {}
end

---Returns the external value.
---@param key string data key
---@return table|nil value
function M.get(key)
    if not key or key == "" then
        return nil
    end
    local external_key = get_key(key)
    return get_data(external_key)
end

---Loads all data from external storage.
---@param callback function function called after execution. The response contains `storage_helper.SUCCESS`.
function M.load(callback)
    local all_data = {}
    for key, external_key in pairs(data_keys) do
        local data = get_data(external_key)
        all_data[key] = data
    end
    storage_helper.handle(callback, storage_helper.SUCCESS, all_data)
end

---Do I need encoded data? Returns `false`.
---@return boolean
function M.use_encode()
    return true
end

return M
