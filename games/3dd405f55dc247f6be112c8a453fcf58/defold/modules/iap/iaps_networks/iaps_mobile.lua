local events = require("modules.iap.iaps_events")

local M = {}

local module_callback
local is_initialized = false

-- Call saved `module_callback` only once. Send result.
---@param response any
local function callback_once(response)
    if module_callback then
        local callback = module_callback
        module_callback = nil
        callback(response)
    end
end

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

---iap listener
---@param self userdata
---@param transaction any
---@param error string
local function iap_listener(self, transaction, error)
    if error == nil then
        if transaction.state == iap.TRANS_STATE_PURCHASED or transaction.state == iap.TRANS_STATE_RESTORED then
            callback_once({result = events.SUCCESS, transaction = transaction})
        elseif transaction.state == iap.TRANS_STATE_PURCHASING then
            return
        elseif transaction.state == iap.TRANS_STATE_UNVERIFIED then
            callback_once({result = events.ERROR, error = "TRANS_STATE_UNVERIFIED"})
        elseif transaction.state == iap.TRANS_STATE_FAILED then
            callback_once({result = events.ERROR, error = "TRANS_STATE_FAILED"})
        end
    else
        callback_once({result = events.ERROR, error = error})
    end
end

---Function is called after creating request for available purchases
---@param self userdata
---@param products any
---@param error string
local function list_callback(self, products, error)
    if error == nil then
        local list = {}
        for index, product in ipairs(products) do
            list[product.ident] = product
        end
        callback_once({result = events.SUCCESS, products = list})
    else
        callback_once({result = events.ERROR, error = error})
    end
end

---Initialize iap
---@param callback function Function after execution. Contains responce with result and data.
function M.init(callback)
    if not iap then
        handle(callback, {result = events.ERROR, error = "iap not supported"})
        return
    end
    is_initialized = true
    iap.set_listener(iap_listener)
    handle(callback, {result = events.SUCCESS})
end

---iap initialized?
---@return boolean
function M.is_initialized()
    return is_initialized
end

---Makes a purchase
---@param id string Purchase ID
---@param callback function Function after execution. Contains responce with result and data.
function M.buy(id, callback)
    if not M.is_initialized() then
        handle(callback, {result = events.ERROR, error = "iap not initialized"})
        return
    end
    -- if iap.get_provider_id() == iap.PROVIDER_ID_APPLE then
    --     handle(callback, {result = events.ERROR, error = "PROVIDER_ID_APPLE"})
    --     return
    -- end
    module_callback = callback
    iap.set_listener(iap_listener)
    iap.buy(id)
end

---Gets a list of all purchases from the list.
---@param items table an array of strings containing the name of the purchases.
---@param callback function Function after execution. Contains responce with result and data.
function M.receive_list(items, callback)
    if not M.is_initialized() then
        handle(callback, {result = events.ERROR, error = "iap not initialized"})
        return
    end
    module_callback = callback
    iap.list(items, list_callback)
end

---NOT WORK. Gets all purchases from server
---@param callback function Function after execution. Contains responce with result and data.
function M.get_purchases(callback)
    if not M.is_initialized() then
        handle(callback, {result = events.ERROR, error = "iap not initialized"})
        return
    end
    handle(callback, {result = events.SUCCESS, error = "iap get_purchases not realized"})
end

---NOT WORK. Confirms a completed purchase.
---@param transaction any
---@param callback function Function after execution. Contains responce with result and data.
function M.consume_purchase(transaction, callback)
    if not M.is_initialized() then
        handle(callback, {result = events.ERROR, error = "iap not initialized"})
        return
    end
    iap.finish(transaction)
    handle(callback, {result = events.SUCCESS, transaction = transaction})
end

return M
