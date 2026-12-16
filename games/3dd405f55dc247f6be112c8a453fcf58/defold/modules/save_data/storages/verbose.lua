local M = {}

M.V_NONE = 0x0000
M.V_ERROR = 0x0001
--When data is missing
M.V_SUCCESS_M = 0x0002
--When data exists
M.V_SUCCESS_E = 0x0004
--When the data is successfully saved
M.V_SUCCESS_S = 0x0008
M.V_ALL = 0xFFFF

---Create vebose object
---@return table
function M.create()
    local data = {}
    data.is_pprint = false
    data.verbose_mode = M.V_ERROR
    return data 
end

---Set verbose mode
---@param verbose table verbose object
---@param value hash Default `verbose.V_ERROR`.
---Available:
---`verbose.V_NONE`, 
---`verbose.V_ERROR`,
---`verbose.V_SUCCESS_E`,
---`verbose.V_SUCCESS_M`,
---`verbose.V_SUCCESS_S`,
---`verbose.V_ALL`. 
function M.set_verbose_mode(verbose, value)
    verbose.verbose_mode = value or M.V_ERROR
end

---Show information via `pprint`. Default `print`.
---@param verbose table verbose object
---@param value boolean Default `false`.
function M.set_pprint_mode(verbose, value)
    verbose.is_pprint = value or false
end

---Print additional info
---@param verbose table verbose object
---@param mode hash the mod for which the data is intended
---@param name string storage name
---@param message string message 
---@param ... any any other data
function M.print_info(verbose, mode, name, message, ...)
    if verbose.verbose_mode == M.NONE then
        return
    end
    if bit.band(mode, verbose.verbose_mode) ~= 0 then
        local str = name .. ": " .. message
        if verbose.is_pprint then
            pprint(str, ...)
        else
            print(str, ...)
        end
    end
end

return M
