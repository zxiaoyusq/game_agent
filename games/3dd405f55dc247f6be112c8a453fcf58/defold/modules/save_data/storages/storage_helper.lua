local utable = require("modules.utils.utable")

local M = {}

M.SUCCESS = hash("success")
M.FAIL = hash("fail")

-- Checks callback available and calls it passing the result
---@param callback function function
function M.handle(callback, ...)
    if callback then
        callback(...)
    end
end

-- Checks callback available and calls it passing the result
---@param callback function function
function M.async_handle(callback, ...)
    if callback then
        local arg = {...}
        timer.delay(0, false, function()
            callback(unpack(arg))
        end)
    end
end

---Retuns userdata like `{ "key": value }`. Copies all data.
---@param save_data table Table with all data
---@return table
function M.get_user_data(save_data)
    local data = {}
    for key, current in pairs(save_data) do
        data[key] = utable.deepcopy(current.value)
    end
    return data
end

---Use `sys.serialize`
---@param data table
---@return string|nil
function M.serialize(data)
    if type(data) == "string" then
        pprint("The data is already serialized")
        return data
    end
    local success, value = pcall(sys.serialize, data)
    if success then
        return value
    else
        pprint("Serialize error: ", value)
        return nil
    end
end

---Use `sys.deserialize`
---@param data string
---@return table|nil
function M.deserialize(data)
    if type(data) == "table" then
        pprint("The data is already deserialized")
        return data
    end
    local success, value = pcall(sys.deserialize, data)
    if success then
        return value
    else
        pprint("Deserialize error: ", value)
        return nil
    end
end

---Encodes data. `crypt.encode_base64`.
---@param data string
---@return string|nil
function M.base64_encode(data)
    local value = crypt.encode_base64(data)
    if value then
        return value
    else
        print("Base64 encode error")
        return nil
    end
end

---Decodes data. `crypt.decode_base64`
---@param data string
---@return string|nil
function M.base64_decode(data)
    local value = crypt.decode_base64(data)
    if value then
        return value
    else
        print("Base64 decode error")
        return nil
    end
end

---Encodes data. First `sys.serialize`, second `crypt.encode_base64`.
---@param data table
---@return string|nil
function M.encode(data)
    if type(data) == "string" then
        pprint("The data is already encoded")
        return data
    end
    local value = M.serialize(data)
    if value then
        value = M.base64_encode(value)
        return value
    end
    return nil
end

---Decodes data. First `crypt.decode_base64`, second `sys.deserialize`.
---@param data string
---@return table|nil
function M.decode(data)
    if type(data) == "table" then
        pprint("The data is already decoded")
        return data
    end
    local value = M.base64_decode(data)
    if value then
        value = M.deserialize(value)
        return value
    end
    return nil
end

return M
