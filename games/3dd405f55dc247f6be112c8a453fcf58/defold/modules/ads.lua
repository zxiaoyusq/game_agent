local M = {}

local ads_wrapper = require("ads_wrapper.ads_wrapper")
local msgs = require("modules.msgs")
local get_data = require("modules.save_data.get_data")
local data = require("modules.data")
local user_data = require("modules.save_data.user_data")
local save = require("modules.save_data.save")
local snd = require("modules.sounds.snd")
local events = require("ads_wrapper.events")
local service = require("modules.services.service")
local info = require("modules.info")
local adblock = require("modules.adblock")

local options = user_data.options

M.LOC_REW_ROCKET = "buy_booster_rocket"
M.LOC_REW_HINT = "buy_booster_hint"
M.LOC_REW_REPLACE = "buy_booster_replace"
M.LOC_REW_MAIN = "mainscreen_gem_reward"
M.LOC_INT_LEVEL_END = "interstitial_level_cleared"

local PP_OOPS = "txt_oops"
local PP_NO_CONNECTION = "txt_no_conection"

---There will be update in the `update_const_data` function
local MIN_LVL_INTERSTITIAL = data.BALANCE.CONST.wins_for_ads
local MIN_SESSION_INTERSTITIAL = 2

local INTERSTITIAL_SKIP_REQUESTS = 1

M.is_showing_now = false

local is_spiner = false
local interstitial_counter = INTERSTITIAL_SKIP_REQUESTS

local function show_spiner()
    if not is_spiner then
        msg.post(msgs.PATH_SPINER, msgs.C_SHOW)
        is_spiner = true
    end
end

local function hide_spiner()
    timer.delay(0, false, function()
        if is_spiner then
            is_spiner = false
            msg.post(msgs.PATH_SPINER, msgs.C_HIDE)
        end
    end)
end

function M.setup()
    service.register_ads_network()

    if options.interstitial_counter ~= nil then
        interstitial_counter = options.interstitial_counter
    end
end

function M.init(callback)
    ads_wrapper.init(true, true, callback)
end

local function interstitial_counter_step(step)
    if step == nil then
        interstitial_counter = INTERSTITIAL_SKIP_REQUESTS
        step = 0
    end
    interstitial_counter = interstitial_counter - step
    if interstitial_counter > INTERSTITIAL_SKIP_REQUESTS then
        interstitial_counter = INTERSTITIAL_SKIP_REQUESTS
    elseif interstitial_counter < 0 then
        interstitial_counter = 0
    end

    if options.interstitial_counter ~= interstitial_counter then
        options.interstitial_counter = interstitial_counter
        save.options()
    end
end

function M.load_rewarded(callback)
    ads_wrapper.load_rewarded(function(response)
        if callback then
            callback(response)
        end
    end)
end

function M.show_info_popup(show_after)
    info.show(show_after)
end

function M.show_rewarded(callback, show_after)
    M.is_showing_now = true
    show_spiner()
    snd.off_all()
    ads_wrapper.show_rewarded(function(response)
        snd.on_all()
        hide_spiner()
        M.is_showing_now = false
        if response.result == events.SUCCESS and response.code ~= events.C_SKIPPED then
            interstitial_counter_step(-1)
            callback(true)
        else
--             if not show_after then
--                 show_after = {}
--             end
-- 
--             if response.code == events.C_SKIPPED then
--                 show_after.key = PP_OOPS
--             elseif response.result == events.ERROR then
--                 show_after.key = PP_OOPS
--                 if response.code == events.C_ERROR_AD_BLOCK then
--                     show_after.key = PP_OOPS
--                 elseif response.code == events.C_ERROR_NO_CONNECTION then
--                     show_after.key = PP_NO_CONNECTION
--                 end
--             end
--             if service.is_adblock_active() then
--                 show_after.key = adblock.get_key()
--             end
-- 
--             if show_after.key then
--                 M.show_info_popup(show_after)
--             end
            callback(false)
        end
    end)
end

function M.is_no_payments()
    return #user_data.stats.payments == 0
end

---Set constants for displaying ads
function M.update_const_data()
    local constants = service.get_ads_constants()
    MIN_LVL_INTERSTITIAL = constants.min_level_for_interstitial or data.BALANCE.CONST.wins_for_ads
    MIN_SESSION_INTERSTITIAL = constants.min_session or 2
end

local function need_to_show_interstitial()
    local is_min_level_for_interstitial = get_data.total_levels() > MIN_LVL_INTERSTITIAL
    local no_payments = M.is_no_payments()
    local min_session = user_data.stats.sessions >= MIN_SESSION_INTERSTITIAL
    return is_min_level_for_interstitial and no_payments and min_session
end

local function need_to_show_next_interstitial()
    return interstitial_counter == 0
end

function M.load_interstitial(callback)
    local show_next = need_to_show_next_interstitial()
    if need_to_show_interstitial() and show_next then
        ads_wrapper.load_interstitial(function(result)
            if callback then
                callback(result)
            end
        end)
    else
        if callback then
            callback()
        end
    end
end

function M.show_interstitial(callback, data, force)
    if need_to_show_interstitial() or force then
        local show_next = need_to_show_next_interstitial()
        interstitial_counter_step(1)
        if show_next or force then
            M.is_showing_now = true
            snd.off_all()
            show_spiner()
            ads_wrapper.show_interstitial(function(response)
                snd.on_all()
                if response.result == events.SUCCESS then
                    interstitial_counter_step()
                end
                M.is_showing_now = false
                hide_spiner()
                if callback then
                    callback(response.result == events.SUCCESS)
                end
            end)
        else
            if callback then
                callback()
            end
        end
    else
        if callback then
            callback()
        end
    end
end

---Starts coroutine. Loads banner for all setup networks.
---@param callback function the function is called after execution.
function M.load_banner(callback)
    ads_wrapper.load_banner(function(result)
        if callback then
            callback(result)
        end
    end)
end

---Starts coroutine. Shows setup banner for next network. Hides the previous banner if it was displayed.
---@param callback function the function is called after execution.
function M.show_banner(callback)
    ads_wrapper.show_banner(function(result)
        if callback then
            callback(result)
        end
    end)
end

---Hides setup banner for current network
---@param callback function the function is called after execution.
function M.hide_banner(callback)
    ads_wrapper.hide_banner(function(result)
        if callback then
            callback(result)
        end
    end)
end

---Hides all setup banners for all networks
---@param callback function the function is called after execution.
function M.hide_banners(callback)
    ads_wrapper.hide_banners(function(result)
        if callback then
            callback(result)
        end
    end)
end

---Starts coroutine. Unloads banner for current networks.
---@param callback function the function is called after execution.
function M.unload_banner(callback)
    ads_wrapper.unload_banner(function(result)
        if callback then
            callback(result)
        end
    end)
end

return M
