local M = {}

local extra_math = require "modules.utils.extra_math"
local formats = require "modules.utils.formats"
local lang = require "modules.localize.lang"

M.downloaded_list = {}

local DEFAULT_FORMAT = "${curr} ${price}"
local CURRENCY = {
    ["USD"] = "$ ${price}",
    ["EUR"] = "€ ${price}",
    ["GBP"] = "£ ${price}",
    ["JPY"] = "¥ ${price}",
    ["CNY"] = "¥ ${price}",
    ["RUB"] = "${price} руб.",
    ["BYN"] = "${price} руб."
}

local CURRENCY_LANG = {
    ["en"] = {
        ["YAN"] = "YAN ${price}"
    },
    ["ru"] = {
        ["YAN"] = "${price} Ян"
    }
}

local tab = {price = 0, curr = ""}

function M.get_purchaise_info(iap_id)
    local info
    if M.downloaded_list[iap_id] then
        info = M.downloaded_list[iap_id]
    else
        info = nil
    end
    return info
end

function M.get_string_price(iap_info)
    tab.curr = iap_info.currency_code
    tab.price = tostring(extra_math.round(iap_info.price, 2))
    local curr_lang = lang.get_current_lang()
    local template = DEFAULT_FORMAT
    if CURRENCY_LANG[curr_lang] then
        template = CURRENCY_LANG[curr_lang][tab.curr] or template
    end
    return formats.interpolate_strinng(CURRENCY[tab.curr] or template, tab)
end

function M.is_special_currency(iap_info)
    return iap_info.currency_code == "YAN"
end

return M
