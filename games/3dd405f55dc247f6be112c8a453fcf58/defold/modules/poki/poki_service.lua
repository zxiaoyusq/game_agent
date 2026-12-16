local sys_storage = require("modules.save_data.storages.sys_storage")
local ads_wrapper = require("ads_wrapper.ads_wrapper")
local platform = require("ads_wrapper.platform")
local anl = require("modules.analytics.anl")
local poki = require("ads_wrapper.ads_networks.poki")
local default_service = require("modules.services.default_service")
local ads = require("modules.ads")
local iaps_poki = require("modules.poki.iaps_poki")
local debug_log = require("modules.debug.debug_log")
local events = require("modules.analytics.events")
local localstorage = require("modules.save_data.storages.localstorage")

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

---Called when an error occurs 
---@param error_data string Some usefull data
---@param error_string string Info about error
local function on_error_handler(error_data, error_string)
    poki_sdk.capture_error(error_string)
end

---Initialize service
---@param callback function
function M.init(callback)
    debug_log.soft_handler = on_error_handler
    M.async_handle(callback)
end

---Initialize saves of service
---@param callback function
function M.init_save(callback)
    M.async_handle(callback)
end

---Register service to wrapper
function M.register_ads_network()
    if platform.is_same(platform.PL_HTML5) and poki.is_supported() then
        local poki_net_id = ads_wrapper.register_network(poki)
        ads_wrapper.setup_video({{id = poki_net_id, count = 1}}, 1)
    else
        default_service.register_ads_network()
    end
end

---Creates array of storages that will be used to find data
---@return table
function M.get_search_storages()
    return {sys_storage, localstorage}
end

---Creates array of storages that will be used to save data
---@return table
function M.get_save_storages()
    if platform.is_same(platform.PL_HTML5) then
        return {localstorage}
    else
        return {sys_storage}
    end
end

---Request review from the service.
---@param callback function
function M.request_review(callback)
    M.async_handle(callback, true)
end

---Initialize server data
---@param callback function
function M.init_server(callback)
    M.async_handle(callback)
end

---Verify site domain and redirect game to fallback link
function M.verify_domain()
    if ga and not sys.get_engine_info().is_debug then
        ga.get_default_tracker().event("On_Init_Service", "On_Init_Service")
    end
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
    if platform.is_same(platform.PL_ANDROID) then
        return sys.get_config("android.package")
    elseif platform.is_same(platform.PL_IOS) then
        return sys.get_config("ios.bundle_identifier")
    else
        return ""
    end
end

---Returns available iap network
---@return table
function M.gets_iap_network()
    return iaps_poki
end

---Check if the game should give out free gems for ads
---@return boolean
function M.is_show_free_gems()
    return true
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
    local anl_google = require("modules.analytics.systems.anl_google")
    anl.add(anl_google)
end

---Check if the adblock is active
---@return boolean
function M.is_adblock_active()
    if poki_sdk then
        return poki_sdk.is_ad_blocked()
    end
    return false
end

---Called before first tutorial start
---@param callback function
function M.before_start_tutorial(callback)
    ads.show_interstitial(function()
        M.async_handle(callback)
    end, nil, true)
    anl.post(events.FIRST_COMMERCIAL_BREAK)
end

---Check if need to show offers
---@return boolean
function M.is_show_money_offers()
    return false
end

---Return some constants for showing ads
---@return table
function M.get_ads_constants()
    local constants = {min_level_for_interstitial = 0, min_session = 1}
    return constants
end

---Return path to the manifest for data files
---@return string|nil
function M.get_manifest()
    return "/platforms/poki/custom/"
end

---Check if need to show rate button
---@return boolean
function M.is_show_rate()
    return false
end

---Check if need to show special ads
---@return boolean
function M.is_show_special_ads()
    return true
end

---Check if need to wait iaps initialization
---@return boolean
function M.wait_iaps()
    return false
end

return M
