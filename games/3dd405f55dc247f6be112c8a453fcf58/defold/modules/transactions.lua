local M = {}

local user_data = require "modules.save_data.user_data"
local get_data = require "modules.save_data.get_data"
local stats_hub = require "modules.save_data.stats_hub"
local save = require "modules.save_data.save"
local data = require "modules.data"
local extra_math = require "modules.utils.extra_math"
local level_creator = require "modules.onet.logic.level_creator"
local utable = require "modules.utils.utable"
local cfg = require "modules.onet.config"
local anl = require "modules.analytics.anl"
local push_notif = require "modules.push_notif"
local time   = require("modules.time")
local debug_log = require("modules.debug.debug_log")

local collection = user_data.collection
local wallet = user_data.wallet
local progress = user_data.progress
local level = user_data.level
local level_info = level.info
local options = user_data.options
local math = math

M.GEMS = hash("gems")
M.FREE = hash("free")

local function monster_first_update_check(col, num)
    local monster = collection[col][num]
    if monster.lvl == 0 then
        stats_hub.set_just_upd_value(col, num, monster.lvl)
    end
end

local function upgrade_card_for_gems(col, num, callback)
    local success = false
    local lvl = collection[col][num].lvl
    local price = data.BALANCE.COST[col][num][lvl]
    if wallet.gems >= price and lvl ~= #data.BALANCE.POWER[col][num] then
        wallet.gems = wallet.gems - price
        monster_first_update_check(col, num)
        collection[col][num].lvl = collection[col][num].lvl + 1
        if collection[col][num].lvl > #data.BALANCE.POWER[col][num] then
            collection[col][num].lvl = #data.BALANCE.POWER[col][num]
        end
        save.wallet()
        save.collection()
        success = true
    end
    callback(success, M.GEMS)
end

local function upgrade_card_for_free(col, num, callback)
    local success = false
    local free = collection[col][num].free
    if free > 0 then
        collection[col][num].free = collection[col][num].free - 1
        monster_first_update_check(col, num)
        if collection[col][num].lvl == 0 then
            wallet.gems = wallet.gems + data.BALANCE.CONST.gems_new_monster
        else
            wallet.gems = wallet.gems + data.BALANCE.CONST.gems_same_monster
        end
        collection[col][num].lvl = collection[col][num].lvl + 1
        if collection[col][num].lvl > #data.BALANCE.POWER[col][num] then
            collection[col][num].lvl = #data.BALANCE.POWER[col][num]
        end
        save.wallet()
        save.collection()
        success = true
    end
    callback(success, M.FREE)
end

function M.upgrade_card(col, num, callback)
    local tile = collection[col][num]
    local cb = function(scs, type)
        if callback then
            callback(scs, type)
        end
        if scs then
            if not get_data.get_tutorial_step_value(cfg.TUTOR_CARDS) then
                M.tutorial_step_done(cfg.TUTOR_CARDS, function()
                    anl.post(anl.E.TUTOR, {step = cfg.TUTOR_CARDS, sub_step = anl.E.T.DONE})
                end)
            end
        end
    end
    if tile.free > 0 then
        upgrade_card_for_free(col, num, cb)
    elseif utable.find_key_by_value(data.BALANCE.CONST.upgrade_level_gems, tile.lvl) then
        upgrade_card_for_gems(col, num, cb)
    end
end

function M.use_key(chest_num, is_extra_key, callback)
    local chest = wallet.chest_slots[chest_num]
    if not chest then
        print("You have no chest with index = " .. chest_num)
        callback(false)
        return
    end
    if is_extra_key then
        wallet.keys = wallet.keys + 1
    end
    if wallet.keys > 0 then
        local max_keys = data.BALANCE.CONST.max_key_counts[wallet.max_key_index]
        if wallet.keys >= max_keys then
            time.set_actual_time(wallet, "last_key_use_time")
        end
        wallet.keys = wallet.keys - 1
        if chest.locks > 0 then
            chest.locks = chest.locks - 1
        end
        save.wallet()
        callback(chest.locks)
        local time_to_recover = (max_keys - wallet.keys) * data.BALANCE.CONST.key_time_regen
        push_notif.register_key(time_to_recover)
        return
    end
    callback(false)
end

function M.check_keys(callback)
    local max_keys = data.BALANCE.CONST.max_key_counts[wallet.max_key_index]
    if wallet.keys < max_keys then
        local dif = time.get_difference(wallet, "last_key_use_time")
        local regen = data.BALANCE.CONST.key_time_regen
        while dif > regen and wallet.keys < max_keys do
            dif = dif - regen
            time.set_plus_time(wallet, "last_key_use_time", regen)
            wallet.keys = wallet.keys + 1
        end
    end
    save.wallet()
    callback()
end

function M.check_free_coins(callback)
    if not wallet.free_coins_wait then
        local dif = time.get_difference(wallet, "last_free_coins_got_time")
        local regen = data.BALANCE.CONST.free_coins_time_regen
        if (dif > regen or dif < 0) and not wallet.free_coins_wait then
            time.set_actual_time(wallet, "last_free_coins_got_time")
            wallet.free_coins_wait = true
        end
    end
    save.wallet()
    callback()
end

function M.get_free_coins(callback)
    wallet.free_coins_wait = false
    wallet.coins = wallet.coins + data.BALANCE.CONST.free_coins_amount
    save.wallet()
    callback()
end

---Checks gems timer and if all is ok gives attempts to user
---@param callback function
function M.check_free_gems(callback)
    local dif = M.get_free_gems_time()
    local regen = data.BALANCE.CONST.free_gems_time_regen
    if dif > regen then
        time.set_plus_time(wallet, "last_free_gems_got_time", dif)
        wallet.last_free_gems_attempts = data.BALANCE.CONST.free_gems_attempts
        save.wallet()
    end
    if callback then
        callback()
    end
end

---Resets gems timer
---@param callback function
function M.reset_gems_time(callback)
    local dif = M.get_free_gems_time()
    time.set_plus_time(wallet, "last_free_gems_got_time", dif)
    save.wallet()
    if callback then
        callback()
    end
end

---Reduces the number of attempts to obtain gems
---@param callback function
function M.get_free_gems(callback)
    if wallet.last_free_gems_attempts > 0 then
        wallet.last_free_gems_attempts = wallet.last_free_gems_attempts - 1
        if wallet.last_free_gems_attempts <= 0 then
            M.reset_gems_time(callback)
        else
            save.wallet()
            if callback then
                callback()
            end
        end
    end
end

---Returns elapsed time since receiving gems and time key
---@return number time
function M.get_free_gems_time()
    return time.get_difference(wallet, "last_free_gems_got_time")
end

function M.get_full_keys_restore_time()
    local max_keys = data.BALANCE.CONST.max_key_counts[wallet.max_key_index]
    if wallet.keys < max_keys then
        local dif = time.get_difference(wallet, "last_key_use_time")
        local regen = data.BALANCE.CONST.key_time_regen
        local time = (max_keys - wallet.keys) * regen - dif
        return time
    end
    return 0
end

function M.get_chest(callback)
    local new_chest_name
    if get_data.get_tutorial_step_value(cfg.TUTOR_CHEST) then
        local chests = {}
        -- create table
        for k, v in pairs(data.BALANCE.CHESTS) do
            if k ~= "ver" then
                if v.drop_chance > 0 then
                    local chest = {}
                    chest.drop = v.drop_chance
                    chest.name = v.name
                    chest.count = v.drop_max_in_row
                    chests[#chests + 1] = chest
                end
            end
        end
        -- remove item if we have a lot of same item in row
        local last_type = wallet.last_chest_type
        local last_count = wallet.last_chest_count
        for k, v in pairs(chests) do
            if v.name == last_type then
                if last_count >= v.count then
                    table.remove(chests, k)
                end
            end
        end
        -- create table for random
        local calc = {}
        for k, v in pairs(chests) do
            calc[v.name] = v.drop
        end
        -- get random item
        new_chest_name = extra_math.random_drop_item(calc)
    else
        new_chest_name = data.BALANCE.CONST.tutorial_2_chest_name
        M.tutorial_step_done(cfg.TUTOR_CHEST, function(success)
            anl.post(anl.E.TUTOR, {step = cfg.TUTOR_CHEST, sub_step = anl.E.T.DONE})
        end)
    end
    if wallet.last_chest_type == new_chest_name then
        wallet.last_chest_count = wallet.last_chest_count + 1
    else
        wallet.last_chest_type = new_chest_name
        wallet.last_chest_count = 1
    end
    save.wallet()
    callback(new_chest_name)
end

function M.on_user_get_reward(callback)
    save.wallet()
    local col = level_info.lvl_col
    if col > 0 then
        wallet.gems = wallet.gems + data.BALANCE.CONST.gems_per_round
    end
    local num = level_info.lvl_num
    local prg = progress[col]
    local score_percent
    if not prg then
        prg = {}
        prg.amount_lvl = 0
        progress[col] = prg
    end
    prg.amount_lvl = prg.amount_lvl + 1
    debug_log.add_breadcrumb("log", "on_user_get_reward: prg.amount_lvl: " .. tostring(prg.amount_lvl))

    local bar_value = {}
    local prize = 0
    if level_info.lvl_mode == cfg.MODE_TIME then
        bar_value.time = level_info.time_in_bar
        local chest_bar_time = data.BALANCE.SCORE[col][num].chest
        local key_bar_time = data.BALANCE.SCORE[col][num].key
        if level_info.total_time >= key_bar_time then
            prize = 2
        elseif level_info.total_time >= chest_bar_time then
            prize = 1
        end
        score_percent = level_info.total_time / key_bar_time
    else
        bar_value.scores = level_info.total_score
        local chest_bar_score = data.BALANCE.SCORE[col][num].chest
        local key_bar_score = data.BALANCE.SCORE[col][num].key
        if level_info.total_score >= key_bar_score then
            prize = 2
        elseif level_info.total_score >= chest_bar_score then
            prize = 1
        end
        score_percent = level_info.total_score / key_bar_score
    end
    stats_hub.save_level_stat(prg.amount_lvl, prize, extra_math.round(score_percent, 2), bar_value)
    local new_circle
    prg.current_num, new_circle = level_creator.get_next_level_num(col, num, prg.amount_lvl)
    if new_circle then
        prg.circle = (prg.circle or 1) + 1
    end
    save.progress()
    callback()
    anl.post(anl.E.LVL_WIN, {col = col, lvl = prg.amount_lvl, score_percent = tostring(extra_math.round(score_percent, 2))})
end

function M.buy_hints(callback)
    local success = false
    local price = data.BALANCE.CONST.buy_hints_price
    if wallet.gems >= price then
        success = true
        wallet.gems = wallet.gems - price
        anl.post(anl.E.SPENT_GEMS, {value = price, type = anl.E.T.HINTS})
        wallet.hints = wallet.hints + data.BALANCE.CONST.buy_hints_count
        save.wallet()
    end
    callback(success)
end

function M.buy_chest_for_coins(callback)
    local success = false
    local current_col = get_data.last_opened_col()
    local price = data.BALANCE.CONST.buy_chest_price[current_col]
    if wallet.coins >= price then
        success = true
        wallet.coins = wallet.coins - price
        -- anl.post(anl.E.SPENT_COINS, {value = price, type = anl.E.T.CHEST})
        -- wallet.hints = wallet.hints + data.BALANCE.CONST.buy_hints_count
        save.wallet()
    end
    callback(success)
    if success and not get_data.get_tutorial_step_value(cfg.TUTOR_BUY_CHEST) then
        M.tutorial_step_done(cfg.TUTOR_BUY_CHEST, function()
            anl.post(anl.E.TUTOR, {step = cfg.TUTOR_BUY_CHEST, sub_step = anl.E.T.DONE})
        end)
    end
end

function M.buy_rockets(callback)
    local success = false
    local price = data.BALANCE.CONST.buy_rocket_price
    if wallet.gems >= price then
        success = true
        wallet.gems = wallet.gems - price
        anl.post(anl.E.SPENT_GEMS, {value = price, type = anl.E.T.ROCKETS})
        wallet.rockets = wallet.rockets + data.BALANCE.CONST.buy_rocket_count
        save.wallet()
    end
    callback(success)
end

function M.add_free_hints(callback)
    wallet.hints = wallet.hints + data.BALANCE.CONST.ads_hints_count
    save.wallet()
    callback(true)
end

function M.add_free_rockets(callback)
    wallet.rockets = wallet.rockets + data.BALANCE.CONST.ads_rocket_count
    save.wallet()
    callback(true)
end

function M.add_free_gems(callback, reset_time)
    wallet.gems = wallet.gems + data.BALANCE.CONST.rewarded_video_free_gems
    save.wallet()
    if reset_time then
        options.rewarded_time = os.time() + data.BALANCE.CONST.rewarded_video_timer
        save.options()
    end
    callback(true)
end

---Buy shuffle. First for free, and then for gems
---@param callback function
function M.buy_shuffle(callback)
    local success = false
    local prices = data.BALANCE.CONST.shuffle_price
    local price = prices[level_info.shuffle_counter] or prices[#prices]
    if progress.shuffles < data.BALANCE.CONST.free_shuffles then
        success = true
    elseif wallet.gems >= price then
        success = true
        wallet.gems = wallet.gems - price
        anl.post(anl.E.SPENT_GEMS, {value = price, type = anl.E.T.SHUFFLE .. level_info.shuffle_counter, key = anl.E.T.SHUFFLE})
        level_info.shuffle_counter = level_info.shuffle_counter + 1
        save.wallet()
    end
    if success then
        progress.shuffles = progress.shuffles + 1
        save.progress()
    end
    callback(success)
end

function M.buy_keys(param, callback)
    local success = false
    local price = data.BALANCE.CONST.open_chest_key_price[param]
    if param == 2 and not get_data.get_tutorial_step_value(cfg.TUTOR_FREE_KEYS) then
        success = true
        wallet.keys = wallet.keys + data.BALANCE.CONST.open_chest_key_amount[param]
        M.tutorial_step_done(cfg.TUTOR_FREE_KEYS, function(_success)
            anl.post(anl.E.TUTOR, {step = cfg.TUTOR_FREE_KEYS, sub_step = anl.E.T.DONE})
        end)
        save.wallet()
    elseif wallet.gems >= price then
        success = true
        wallet.gems = wallet.gems - price
        anl.post(anl.E.SPENT_GEMS, {value = price, type = anl.E.T.KEYS .. param, key = anl.E.T.KEYS})
        wallet.keys = wallet.keys + data.BALANCE.CONST.open_chest_key_amount[param]
        save.wallet()
    end
    callback(success)
end

local function get_card_number(col)
    local min, max = data.BALANCE.CONST.chest_monster_drop_min[col], data.BALANCE.CONST.chest_monster_drop_max[col]
    local in_row = data.BALANCE.CONST.monster_drop_in_row[col]
    local col_data = progress[col] -- new_in_row_cards_count, cards_count
    local row = col_data.new_in_row_cards_count
    local total = col_data.cards_count
    local count_of_opened = get_data.collection_count_opened_card(col)
    local count_of_closed = #collection[col] - count_of_opened
    local needed_level = row >= in_row and 1 or -1
    needed_level = (count_of_closed + total >= max and count_of_closed > 0) and 0 or needed_level
    needed_level = (total < min and count_of_closed == 1) and 1 or needed_level
    if col == 1 and count_of_opened == 1 then
        needed_level = 0
    end
    local num
    repeat
        num = math.random(1, #collection[col])
    until (needed_level == -1 or collection[col][num].lvl == needed_level)
    if collection[col][num].lvl == 0 then
        col_data.new_in_row_cards_count = col_data.new_in_row_cards_count + 1
    else
        col_data.new_in_row_cards_count = 0
    end
    col_data.cards_count = col_data.cards_count + 1
    save.progress()
    return num
end

---Add a prize again to the wallet
---@param chest_name string
---@param prize table
---@param callback function
function M.add_prize(chest_name, prize, callback)
    for k, v in pairs(prize) do
        if k ~= "cards" then
            for _, c in pairs(v) do
                wallet[k] = wallet[k] + c
                if k == "gems" then
                    anl.post(anl.E.EARN_GEMS, {value = c, type = anl.E.T.CHEST .. chest_name, key = anl.E.T.CHEST})
                end
            end
        else
            for _, c in pairs(v) do
                collection[c.col][c.num].free = collection[c.col][c.num].free + 1
            end
        end
    end
    save.wallet()
    save.collection()
    if callback then
        callback()
    end
end

function M.take_chest_prizes(chest_name, callback, slot)
    local prizes = {}
    local col = level_info.lvl_col
    local chest = utable.find_element_by_value_in_field(data.BALANCE.CHESTS, "name", chest_name)
    local temp
    -- add gems
    for i = 1, chest.gems do
        if not prizes.gems then
            prizes.gems = {}
        end
        temp = math.random(chest.gems_min, chest.gems_max)
        prizes.gems[#prizes.gems + 1] = temp
    end
    -- add coins
    for i = 1, chest.coins do
        if not prizes.coins then
            prizes.coins = {}
        end
        temp = math.random(chest.coins_min, chest.coins_max)
        prizes.coins[#prizes.coins + 1] = math.floor(temp * data.BALANCE.CONST.chest_coins_mult[col])
    end
    -- random_field
    local element = {gems_rand = chest.gems_rand, keys_rand = chest.keys_rand, hints_rand = chest.hints_rand}
    -- if not get_data.get_tutorial_step_value(cfg.TUTOR_OPEN_CHEST) then
    --   element = {
    --     keys_rand = 1
    --   }
    -- end
    local amount = level_info.amount_lvl
    if col > 1 or (amount and amount >= data.BALANCE.CONST.rocket_starts_from_lvl) then
        element.rockets_rand = chest.rockets_rand
    end
    local rand_element = extra_math.random_drop_item(element)
    if rand_element then
        rand_element = string.gsub(rand_element, "_rand", "")
        -- add random
        if not prizes[rand_element] then
            prizes[rand_element] = {}
        end
        temp = math.random(chest[rand_element .. "_min"], chest[rand_element .. "_max"])
        if not get_data.get_tutorial_step_value(cfg.TUTOR_OPEN_CHEST) then
            temp = chest[rand_element .. "_max"]
        end
        prizes[rand_element][#prizes[rand_element] + 1] = temp
    end
    -- add cards
    local card
    local current_col = user_data.options.lvl_col -- get_data.last_opened_col()
    for i = 1, chest.cards do
        if not prizes.cards then
            prizes.cards = {}
        end
        card = {}
        card.col = current_col
        card.num = get_card_number(current_col)
        prizes.cards[#prizes.cards + 1] = card
    end
    -- save prizes
    for k, v in pairs(prizes) do
        if k ~= "cards" then
            for _, c in pairs(v) do
                wallet[k] = wallet[k] + c
                if k == "gems" then
                    anl.post(anl.E.EARN_GEMS, {value = c, type = anl.E.T.CHEST .. chest_name, key = anl.E.T.CHEST})
                end
            end
        else
            for _, c in pairs(v) do
                collection[c.col][c.num].free = collection[c.col][c.num].free + 1
            end
        end
    end
    if slot then
        wallet.chest_slots[slot] = nil
    end
    save.wallet()
    save.collection()
    callback(prizes)
    if not get_data.get_tutorial_step_value(cfg.TUTOR_OPEN_CHEST) then
        M.tutorial_step_done(cfg.TUTOR_OPEN_CHEST, function()
            anl.post(anl.E.TUTOR, {step = cfg.TUTOR_OPEN_CHEST, sub_step = anl.E.T.DONE})
        end)
    end
end

function M.iap_buy(transaction, callback)
    local num = utable.find_key_by_value(data.BALANCE.CONST.iap_ids, transaction.ident)
    if num then
        local gems = data.BALANCE.CONST.iap_gems[num]
        wallet.gems = wallet.gems + gems
        anl.post(anl.E.EARN_GEMS, {value = gems, type = anl.E.T.IAP_SHOP .. num, key = anl.E.T.IAP_SHOP})
    elseif utable.find_key_by_value(data.BALANCE.CONST.iap_ids_offer_1, transaction.ident) then
        num = utable.find_key_by_value(data.BALANCE.CONST.iap_ids_offer_1, transaction.ident)
        local gems = data.BALANCE.CONST.iap_gems_offer_1[num]
        local keys = data.BALANCE.CONST.iap_keys_offer_1[num]
        wallet.gems = wallet.gems + gems
        wallet.keys = wallet.keys + keys
        anl.post(anl.E.EARN_GEMS, {value = gems, type = anl.E.T.IAP_OFFER_1 .. num, key = anl.E.T.IAP_OFFER_1})
    elseif utable.find_key_by_value(data.BALANCE.CONST.iap_ids_offer_2, transaction.ident) then
        num = utable.find_key_by_value(data.BALANCE.CONST.iap_ids_offer_2, transaction.ident)
        local gems = data.BALANCE.CONST.iap_gems_offer_2[num]
        local rockets = data.BALANCE.CONST.iap_rockets_offer_2[num]
        local keys = data.BALANCE.CONST.iap_keys_offer_2[num]
        wallet.gems = wallet.gems + gems
        wallet.rockets = wallet.rockets + rockets
        wallet.keys = wallet.keys + keys
        anl.post(anl.E.EARN_GEMS, {value = gems, type = anl.E.T.IAP_OFFER_2 .. num, key = anl.E.T.IAP_OFFER_2})
    elseif utable.find_key_by_value(data.BALANCE.CONST.iap_ids_offer_3, transaction.ident) then
        num = utable.find_key_by_value(data.BALANCE.CONST.iap_ids_offer_3, transaction.ident)
        local keys = data.BALANCE.CONST.iap_keys_offer_3[num]
        wallet.keys = wallet.keys + keys
    end
    save.wallet()
    callback()
end

function M.tutorial_step_done(step, callback, set_num)
    set_num = set_num or 1
    local values = progress.tutorial_steps_done
    values[step] = set_num
    save.progress()
    callback()
end

return M
