local events = require("modules.iap.iaps_events")

local M = {}

local is_initialized = false

-- Checks callback available and calls it passing the result
---It is necessary to use timer for the coroutine to continue.
---@param callback function function
---@param response table
local function handle(callback, response)
    if callback then
        timer.delay(0, false, function()
            callback(response)
        end)
    end
end

---Initialize iap
---@param callback function Function after execution. Contains responce with result and data.
function M.init(callback)
    is_initialized = true
    handle(callback, {result = events.SUCCESS})
end

---api initialized?
---@return boolean
function M.is_initialized()
    return is_initialized
end

---Makes a purchase
---@param id string Purchase ID
---@param callback function Function after execution. Contains responce with result and data.
function M.buy(id, callback)
    handle(callback, {result = events.ERROR, error = "Poki does not support purchases"})
end

---Gets a list of all purchases from the list.
---@param items table an array of strings containing the name of the purchases.
---@param callback function Function after execution. Contains responce with result and data.
function M.receive_list(items, callback)
    handle(callback, {result = events.SUCCESS, products = {}})
end

---Gets all purchases from server
---@param callback function Function after execution. Contains responce with result and data.
function M.get_purchases(callback)
    handle(callback, {result = events.SUCCESS, purchases = {}})
end

---Confirms a completed purchase.
---@param transaction any
---@param callback function Function after execution. Contains responce with result and data.
function M.consume_purchase(transaction, callback)
    handle(callback, {result = events.ERROR, transaction = transaction, error = "Poki does not support purchases"})
end

return M
