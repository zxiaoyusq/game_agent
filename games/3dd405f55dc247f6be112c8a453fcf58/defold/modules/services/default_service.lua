local sys_storage = require("modules.save_data.storages.sys_storage")
local ads_wrapper = require("ads_wrapper.ads_wrapper")
local iaps_test = require("modules.iap.iaps_networks.iaps_test")
local iaps_mobile = require("modules.iap.iaps_networks.iaps_mobile")
local anl = require("modules.analytics.anl")
local anl_debug = require("modules.analytics.systems.anl_debug")
local data = require("modules.data")

local M = {}

M.ignore_list = {}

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

---Initialize service
---@param callback function
function M.init(callback)
    M.async_handle(callback)
end

---Initialize saves of service
---@param callback function
function M.init_save(callback)
    M.async_handle(callback)
end

---Register service to wrapper
function M.register_ads_network()
    local test = require("ads_wrapper.ads_networks.test")
    local test_net_1 = ads_wrapper.register_network(test.network1)
    local test_net_2 = ads_wrapper.register_network(test.network2)
    ads_wrapper.setup_video({{id = test_net_1, count = 1}, {id = test_net_2, count = 1}}, 2)
    ads_wrapper.setup_banner({{id = test_net_1, count = 1}}, 1)
end

---Creates array of storages that will be used to find data
---@return table
function M.get_search_storages()
    return {sys_storage}
end

---Creates array of storages that will be used to save data
---@return table
function M.get_save_storages()
    return {sys_storage}
end

---Request review from the service.
---@param callback function
function M.request_review(callback)
    M.async_handle(callback, false)
end

---Initialize server data
---@param callback function
function M.init_server(callback)
    M.async_handle(callback)
end

---Verify site domain and redirect game to fallback link
function M.verify_domain()
end

---Return device language
---@return string|nil
function M.get_lang()
    return nil
end

---Checks if the server is available
---@return boolean
function M.is_server_available()
    return false
end

---Get the number of saves.
---@param callback function
function M.get_save_count(callback)
    M.async_handle(callback)
end

---Set the number of saves.
---@param save_count number number of saves
function M.set_save_count(save_count)
end

---Return server storage
---@return table|nil
function M.get_server_storage()
    return nil
end

---Returns purchases prefix
---@return string
function M.get_app_id()
    local platform = sys.get_sys_info().system_name
    if platform == "Android" then
        return sys.get_config("android.package")
    elseif platform == "iPhone OS" then
        return sys.get_config("ios.bundle_identifier")
    else
        return ""
    end
end

---Returns available iap network
---@return table
function M.gets_iap_network()
    if sys.get_engine_info().is_debug then
        return iaps_test
    else
        return iaps_mobile
    end
end

---Check if the game should give out free gems for ads
---@return boolean
function M.is_show_free_gems()
    return false
end

---Check if the game should show ads banner
---@return boolean
function M.is_show_banner()
    return false
end

---Check if need to get free shuffle for rewarded video
---@return boolean
function M.is_get_rewarded_shuffle()
    return true
end

---Setup all used analytics for services
function M.setup_analytics()
    anl.add(anl_debug)
end

---Check if need to show offers
---@return boolean
function M.is_show_money_offers()
    return true
end

---Return some constants for showing ads
---@return table
function M.get_ads_constants()
    local constants = {min_level_for_interstitial = data.BALANCE.CONST.wins_for_ads, min_session = 2}
    return constants
end

---Return path to the manifest for data files
---@return string|nil
function M.get_manifest()
    return nil
end

---Check if need to show rate button
---@return boolean
function M.is_show_rate()
    return true
end

---Check if need to show special ads
---@return boolean
function M.is_show_special_ads()
    return false
end

---Check if need to wait iaps initialization
---@return boolean
function M.wait_iaps()
    return true
end

---Check if the adblock is active
---@return boolean
function M.is_adblock_active()
    return false
end

return M
