local M = {}

local iaps_manager = require("modules.iap.iaps_manager")
local iaps_data = require("modules.iap.iaps_data")
local data = require("modules.data")
local utable = require("modules.utils.utable")
local transactions = require("modules.transactions")
local stats_hub = require("modules.save_data.stats_hub")
local events = require("modules.iap.iaps_events")
local msgs = require("modules.msgs")
local save = require("modules.save_data.save")
local service = require("modules.services.service")
local info = require("modules.info")
local debug_log = require("modules.debug.debug_log")

local app_id = ""
local all_iaps = {}

local TXT_OOPS = "txt_oops"

-- Checks callback available and calls it passing the result
---@param callback function function
local function handle(callback, ...)
    if callback then
        callback(...)
    end
end

---Call after a success purchase.
---@param callback function Function after execution.
---@param transaction iap_purchase
local function purchase_done(callback, transaction)
    transactions.iap_buy(transaction, function()
        stats_hub.save_payment(transaction)
        M.consume_purchase(transaction, function(result)
            if result then
                msg.post(msgs.PATH_SPINER, msgs.C_HIDE)
                handle(callback, transaction)
            else
                handle(callback, nil)
            end
        end)
    end)
end

---Adds prefix to purchases list.
---@param items table string array
local function convert_items(items)
    if app_id ~= "" then
        for k, v in pairs(items) do
            items[k] = app_id .. v
        end
    end
end

---Updates the purchases list.
---@param callback function Function after execution.
---@param products table `{string = iap_item}`
local function list_callback(callback, products)
    iaps_data.downloaded_list = products or {}
    handle(callback, products)
end

---Shows error popup.
---@param error string
local function on_error(error)
    pprint("IAPS error", error)
    debug_log.send_log({
        message = "IAPS error",
        level = "error",
        extra = {
            error_data = utable.serialize_table(error)
        }
    })
    msg.post(msgs.PATH_SPINER, msgs.C_HIDE)
    info.show({key = TXT_OOPS})
end

---Selects an available network. Forms a purchases list.
---@param callback function Function after execution.
function M.init(callback)
    app_id = service.get_app_id()
    all_iaps = utable.merge(data.BALANCE.CONST.iap_ids, data.BALANCE.CONST.iap_ids_offer_1, data.BALANCE.CONST.iap_ids_offer_3) -- data.BALANCE.CONST.iap_ids_offer_2
    convert_items(data.BALANCE.CONST.iap_ids)
    convert_items(data.BALANCE.CONST.iap_ids_offer_1)
    -- convert_items(data.BALANCE.CONST.iap_ids_offer_2)
    convert_items(data.BALANCE.CONST.iap_ids_offer_3)
    convert_items(all_iaps)
    iaps_manager.init(service.gets_iap_network(), function(response)
        if response.result == events.SUCCESS then
            M.receive_list(callback)
        else
            on_error(response.error)
            handle(callback)
        end
    end)
end

---Makes a purchase. Shows spinner.
---@param id string Purchase ID
---@param callback function Function after execution.
function M.buy(id, callback)
    msg.post(msgs.PATH_SPINER, msgs.C_SHOW)
    iaps_manager.buy(id, function(response)
        if response.result == events.SUCCESS then
            purchase_done(callback, response.transaction)
        else
            on_error(response.error)
        end
        save.check_server_saves()
    end)
end

---Confirms a completed purchase.
---@param transaction any 
---@param callback function Function after execution.
function M.consume_purchase(transaction, callback)
    iaps_manager.consume_purchase(transaction, function(response)
        if response.result == events.SUCCESS then
            handle(callback, response)
        else
            on_error(response.error)
            handle(callback)
        end
    end)
end

---Gets a list of all purchases from the list.
---@param callback function Function after execution.
function M.receive_list(callback)
    iaps_manager.receive_list(all_iaps, function(response)
        if response.result == events.SUCCESS then
            list_callback(callback, response.products)
        else
            on_error(response.error)
            list_callback(callback, nil)
        end
    end)
end

---Gets a list of all purchases from the list.
---@param callback function Function after execution.
function M.get_purchases(callback)
    iaps_manager.get_purchases(function(response)
        if response.result == events.SUCCESS then
            handle(callback)
        else
            on_error(response.error)
            handle(callback)
        end
    end)
end

return M
