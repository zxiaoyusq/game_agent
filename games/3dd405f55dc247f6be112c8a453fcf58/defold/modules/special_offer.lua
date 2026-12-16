local M = {}

local user_data = require "modules.save_data.user_data"
local data = require "modules.data"
local msgs = require "modules.msgs"
local get_data = require "modules.save_data.get_data"
local save = require "modules.save_data.save"
local cfg = require "modules.onet.config"
local service = require "modules.services.service"

local wallet = user_data.wallet
local options = user_data.options

function M.get_shop()
    if not service.is_show_money_offers() then
        return msgs.POPUP_REWARDED_VIDEO
    end
    if #user_data.stats.payments == 0 and get_data.total_levels() < data.BALANCE.CONST.wins_for_ads then
        return msgs.POPUP_GEMS_OFFER_1
    end
    return msgs.POPUP_GEMS_SHOP
end

function M.try_to_start_offer_3()
    local count = get_data.total_levels()
    local cond = data.BALANCE.CONST.iap_case_offer_3
    if os.time() < options.offer_3_time then
        return true
    elseif not options.offer_3_reseted then
        M.reset_offer_3()
    end
    if options.offer_3_next < cond[1] then
        options.offer_3_next = cond[1]
    end
    if count >= options.offer_3_next and wallet.keys <= cond[3] and user_data.stats.sessions >= cond[4] and
        get_data.get_tutorial_step_value(cfg.TUTOR_FREE_KEYS) then
        options.offer_3_time = os.time() + cond[2]
        options.offer_3_reseted = false
        save.options()
        return true
    end
end

function M.reset_offer_3()
    local count = get_data.total_levels()
    local cond = data.BALANCE.CONST.iap_case_offer_3
    options.offer_3_time = 0
    options.offer_3_next = count + cond[1]
    options.offer_3_reseted = true
    save.options()
end

return M
