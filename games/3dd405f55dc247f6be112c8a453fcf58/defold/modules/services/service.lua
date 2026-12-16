local default_service = require("modules.services.default_service")

local M = {}

local service = default_service

---Set service
---@param _service any
function M.set_service(_service)
    service = _service
end

---Return current service
---@return any
function M.get_service()
    return service
end

---Initialize service
---@param callback function
function M.init(callback)
    service.init(callback)
end

---Initialize saves of service
---@param callback function
function M.init_save(callback)
    service.init_save(callback)
end

---Register service to wrapper
function M.register_ads_network()
    service.register_ads_network()
end

---Creates array of storages that will be used to find data
---@return table
function M.get_search_storages()
    return service.get_search_storages()
end

---Creates array of storages that will be used to save data
---@return table
function M.get_save_storages()
    return service.get_save_storages()
end

---Request review from the service.
---@param callback function `function(success, err)`
function M.request_review(callback)
    service.request_review(callback)
end

---Initialize server data
---@param callback function
function M.init_server(callback)
    service.init_server(callback)
end

---Verify site domain and redirect game to fallback link
function M.verify_domain()
    service.verify_domain()
end

---Return device language
---@return string|nil
function M.get_lang()
    return service.get_lang()
end

---Checks if the server is available
---@return boolean
function M.is_server_available()
    return service.is_server_available()
end

---Get the number of saves.
---@param callback function
function M.get_save_count(callback)
    service.get_save_count(callback)
end

---Set the number of saves.
---@param save_count number number of saves
function M.set_save_count(save_count)
    service.set_save_count(save_count)
end

---Return server storage
---@return table|nil
function M.get_server_storage()
    return service.get_server_storage()
end

---Returns purchases prefix
---@return string
function M.get_app_id()
    return service.get_app_id()
end

---Returns available iap network
---@return table
function M.gets_iap_network()
    return service.gets_iap_network()
end

---Check if the game should give out free gems for ads
---@return boolean
function M.is_show_free_gems()
    return service.is_show_free_gems()
end

---Check if the game should show ads banner
---@return boolean
function M.is_show_banner()
    return service.is_show_banner()
end

---Check if need to get free shuffle for rewarded video
---@return boolean
function M.is_get_rewarded_shuffle()
    return service.is_get_rewarded_shuffle()
end

---Setup all used analytics for services
function M.setup_analytics()
    service.setup_analytics()
end

---Check if the adblock is active
---@return boolean
function M.is_adblock_active()
    return service.is_adblock_active()
end

---Called before first tutorial start
---@param callback function
function M.before_start_tutorial(callback)
    service.before_start_tutorial(callback)
end

---Check if need to show offers
---@return boolean
function M.is_show_money_offers()
    return service.is_show_money_offers()
end

---Return some constants for showing ads
---@return table
function M.get_ads_constants()
    return service.get_ads_constants()
end

---Return path to the manifest for data files
---@return string|nil
function M.get_manifest()
    return service.get_manifest()
end

---Check if need to show rate button
---@return boolean
function M.is_show_rate()
    return service.is_show_rate()
end

---Check if need to show special ads
---@return boolean
function M.is_show_special_ads()
    return service.is_show_special_ads()
end

---Check if need to wait iaps initialization
---@return boolean
function M.wait_iaps()
    return service.wait_iaps()
end

return M
