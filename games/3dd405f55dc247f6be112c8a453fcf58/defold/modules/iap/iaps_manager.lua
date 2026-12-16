local M = {}

local events = require("modules.iap.iaps_events")

local network = nil

---@class iap_purchase
---@field ident string

---@class iap_item
---@field currency_code string
---@field price number

---Call callback in the second frame. Send result.
---It is necessary to use timer for the coroutine to continue.
---@param responce hash
local function callback_delay(callback, responce)
    if callback then
        timer.delay(0, false, function()
            callback(responce)
        end)
    end
end

---Checks internet connection and print attention
---@return boolean
local function check_connection()
    if M.is_internet_connected() then
        return true
    else
        print("IAPS_MANAGER: No connection.")
        return false
    end
end

---Checks network and print attention
---@return boolean
local function check_network()
    if not network or not network.is_initialized() then
        print("IAPS_MANAGER: Network not configured.")
        return false
    end
    return true
end

---Sets active networks
---@param used_network any
---@param callback function Function after execution. Contains responce with result and data.
function M.init(used_network, callback)
    if not used_network then
        callback_delay(callback, {result = events.ERROR})
        return
    end
    network = used_network
    if not network.is_initialized() then
        network.init(callback)
    else
        callback_delay(callback, {result = events.SUCCESS})
    end
end

---Checks if there is an internet connection
---@return boolean
function M.is_internet_connected()
    return sys.get_connectivity() ~= sys.NETWORK_DISCONNECTED
end

---Makes a purchase
---@param id string Purchase ID
---@param callback function Function after execution. Contains responce with result and transaction data.
function M.buy(id, callback)
    if not check_connection() or not check_network() then
        callback_delay(callback, {result = events.ERROR})
        return
    end
    if not id then
        callback_delay(callback, {result = events.ERROR, "Id cannot be nil"})
        return
    end
    network.buy(id, callback)
end

---Gets a list of all purchases from the list.
---@param items table an array of strings containing the name of the purchases.
---@param callback function Function after execution. Contains responce with result and data.
function M.receive_list(items, callback)
    if not check_connection() or not check_network() then
        callback_delay(callback, {result = events.ERROR})
        return
    end
    network.receive_list(items, callback)
end

---Gets all purchases from server
---@param callback function Function after execution. Contains responce with result and list with all purchases.
function M.get_purchases(callback)
    if not check_connection() or not check_network() then
        callback_delay(callback, {result = events.ERROR})
        return
    end
    network.get_purchases(callback)
end

---Confirms a completed purchase.
---@param transaction iap_purchase 
---@param callback function Function after execution. Contains responce with result and data.
function M.consume_purchase(transaction, callback)
    if not check_connection() or not check_network() then
        callback_delay(callback, {result = events.ERROR})
        return
    end
    network.consume_purchase(transaction, callback)
end

return M
