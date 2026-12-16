local events = require("modules.iap.iaps_events")

local M = {}

local TOKEN = 0
local is_initialized = false

M.items = {}
M.purchases = {}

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

---Creates test purchase
---@param id string name
---@return iap_purchase
local function create_purchase(id)
    local purchase = {}
    purchase.ident = id
    -- rest for tests
    purchase.finish = false
    purchase.purchase_token = TOKEN
    table.insert(M.purchases, purchase)
    TOKEN = TOKEN + 1
    return purchase
end

---Creates test item
---@param id string name
---@return iap_item
local function create_item(id)
    local item = {}
    item.currency_code = "USD"
    item.id = id
    item.price = math.random(10, 50) + 0.99
    table.insert(M.items, item)
    return item
end

---Initialize iap
---@param callback function Function after execution. Contains responce with result and data.
function M.init(callback)
    print("IAP_TEST: init")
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
    print("IAP_TEST: buy id:", id)
    local purchase = create_purchase(id)
    -- handle(callback, {result = events.ERROR, error = "ERRROR RORORORORORO"})
    handle(callback, {result = events.SUCCESS, transaction = purchase})
end

---Gets a list of all purchases from the list.
---@param items table an array of strings containing the name of the purchases.
---@param callback function Function after execution. Contains responce with result and data.
function M.receive_list(items, callback)
    for i, id in ipairs(items) do
        create_item(id)
    end
    local products = {}
    for i, item in ipairs(M.items) do
        products[item.id] = item
    end
    handle(callback, {result = events.SUCCESS, products = products})
end

---Gets all purchases from server
---@param callback function Function after execution. Contains responce with result and data.
function M.get_purchases(callback)
    handle(callback, {result = events.SUCCESS, purchases = M.purchases})
end

---Confirms a completed purchase.
---@param transaction any
---@param callback function Function after execution. Contains responce with result and data.
function M.consume_purchase(transaction, callback)
    local success = false
    for i, purchase in ipairs(M.purchases) do
        if purchase.purchase_token == transaction.purchase_token then
            purchase.finish = false
            success = true
            break
        end
    end
    if success then
        handle(callback, {result = events.SUCCESS, transaction = transaction})
    else
        handle(callback, {result = events.ERROR, transaction = transaction, error = "transaction not founds"})
    end
end

return M
