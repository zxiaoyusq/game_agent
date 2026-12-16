local M = {}

local user_data = require "modules.save_data.user_data"
local anl = require "modules.analytics.anl"
local save = require "modules.save_data.save"
local utable = require("modules.utils.utable")
local debug_log = require("modules.debug.debug_log")

M.stats = user_data.stats
local level = user_data.level
local level_info = level.info
local progress = user_data.progress

local MAX_STATS_COUNT = 10
local TREES_COUNT = 3

---Initialize some special data for stats
---@param self table
---@param lvl number real level number from data
function M.init_level_data_stats(self, lvl)
    local stat = M.get_stat_data(level_info.lvl_col, level_info.amount_lvl)
    if stat then
        local special_stat = stat[lvl] or {}
        special_stat.shuffle_show = (special_stat.shuffle_show or 0)
        special_stat.shuffle_made = (special_stat.shuffle_made or 0)
        special_stat.hint_use = (special_stat.hint_use or 0)
        stat[lvl] = special_stat
        save.stats()
    end
end

---Called when level end. Send addition data to the analitics and clear it
---@param self table
---@param lvl number real level number from data
function M.data_event_post(self, lvl)
    local special_stat = M.get_special_stat_data(level_info.lvl_col, level_info.amount_lvl, lvl)
    if special_stat then
        anl.post(anl.E.LVL_DATA, {
            circle = progress[level_info.lvl_col].circle,
            file_name = level.data[level_info.lvl_stage].file_name,
            col = level_info.lvl_col,
            shuffle_show = special_stat.shuffle_show,
            shuffle_made = special_stat.shuffle_made,
            hint_use = special_stat.hint_use,
            rocket_use = special_stat.rocket_use
        })
        M.clear_special_stat_data(level_info.lvl_col, level_info.amount_lvl, lvl)
    end
end

---Increase stat data
---@param object table
---@param name string property name
---@param error_info string some info
local function increase_stat(object, name, error_info)
    if object then
        if not object[name] then
            object[name] = 0
        end
        object[name] = object[name] + 1
    else
        debug_log.send_log({
            message = "Record Stat Error: attempt to index local 'stat' (a nil value)",
            level = "info",
            extra = {
                error_info = error_info or "",
                progress = utable.serialize_table(progress or {}),
                stats = utable.serialize_table(M.stats[level_info.lvl_col])
            }
        })
    end
end

---Record stat data by name
---@param self table
---@param name string property name
function M.record_stat_data(self, name)
    ---Some info for errors
    debug_log.add_breadcrumb("log",
        "record_stat_data: lvl_col: " .. tostring(level_info.lvl_col) .. "; amount_lvl: " .. tostring(level_info.amount_lvl) .. "; lvl_stage: " ..
            tostring(level_info.lvl_stage))

    local stat = M.get_stat_data(level_info.lvl_col, level_info.amount_lvl)
    increase_stat(stat, name, "stat")
    local special_stat = M.get_special_stat_data(level_info.lvl_col, level_info.amount_lvl, level_info.lvl_stage)
    increase_stat(special_stat, name, "special_stat")
    save.stats()
end

---Add shuffle show info to stat for current level_info
---@param self table
function M.add_shuffle_show(self)
    M.record_stat_data(self, "shuffle_show")
end

---Add shuffle info to stat for current level_info
---@param self table
function M.add_shuffle_made(self)
    M.record_stat_data(self, "shuffle_made")
end

---Add hint info to stat for current level_info
---@param self table
function M.add_hint(self)
    M.record_stat_data(self, "hint_use")
end

---Add rocket info to stat for current level_info
---@param self table
function M.add_rocket(self)
    M.record_stat_data(self, "rocket_use")
end

---Called when level started
---@param self table
---@param col number tree number
function M.start_level(self, col)
    local amount = progress[col].amount_lvl + 1 -- level number of the current tree
    local stat = M.get_stat_data(col, amount)
    if not stat then
        M.create_stat_data(col, amount)
        anl.post(anl.E.LVL_START, {col = col, lvl = amount})
    end
end

---Add starts count to current level stat
---@param self table
---@param col number tree number
function M.starts_counter(self, col)
    local lvl = progress[col].amount_lvl + 1
    local stat = M.get_stat_data(col, lvl)
    if stat then
        stat.starts = (stat.starts or -1) + 1
        save.stats()
    end
end

---Record prizes after level ends
---@param lvl number full level number of the current tree
---@param prize number prizes count
---@param percent number
---@param bar_value table some values like `{ scores = number }`
function M.save_level_stat(lvl, prize, percent, bar_value)
    local stat = M.get_stat_data(level_info.lvl_col, lvl)
    if stat then
        stat.prize = prize
        stat.percent = percent
        for k, v in pairs(bar_value) do
            stat[k] = v
        end
        save.stats()
    end
end

---Create offset value if it doesn't exists
---@param col any
local function check_offset(col)
    if M.stats.offsets[col] == nil then
        M.stats.offsets[col] = 0
    end
end

---Return offset value for col stats array
---@param col number tree number
---@return integer
function M.get_stat_offset(col)
    check_offset(col)
    return M.stats.offsets[col]
end

---Set offset value for col stats array
---@param col number tree number
---@param value number offset value
function M.set_stat_offset(col, value)
    check_offset(col)
    M.stats.offsets[col] = value
end

---Remove old stats data for current tree
---@param col number tree number
function M.check_stat_array(col)
    local array = M.stats[col]
    if array then
        local offset = M.get_stat_offset(col)
        while #array > MAX_STATS_COUNT do
            table.remove(array, 1)
            offset = offset + 1
        end
        M.set_stat_offset(col, offset)
    end
end

---Remove old stats data for all trees
function M.check_all_stats_arrays()
    for i = 1, TREES_COUNT do
        M.check_stat_array(i)
    end
    save.stats()
end

---Create and return stat data if it dosn't exists
---@param col number tree number
---@param lvl_number number full level number of the current tree
---@return table
function M.create_stat_data(col, lvl_number)
    local stat_data = nil
    if not M.stats[col] then
        M.stats[col] = {}
    end
    local offset = M.get_stat_offset(col)
    local offset_lvl_number = lvl_number - offset
    -- local lvl
    if not M.stats[col][offset_lvl_number] then
        M.stats[col][offset_lvl_number] = {}
    end
    stat_data = M.stats[col][offset_lvl_number]
    M.check_stat_array(col)
    stat_data.lvl_number = lvl_number
    return stat_data
end

---Return stat data if it exists
---@param col number tree number
---@param lvl_number number full level number of the current tree
---@return table|nil
function M.get_stat_data(col, lvl_number)
    local offset = M.get_stat_offset(col)
    local offset_lvl_number = lvl_number - offset
    if M.stats[col] and M.stats[col][offset_lvl_number] then
        return M.stats[col][offset_lvl_number]
    end
    return nil
end

---Return special stat data if it exists
---@param col number tree number
---@param lvl_number number full level number of the current tree
---@param lvl number real level number from data
---@return table|nil
function M.get_special_stat_data(col, lvl_number, lvl)
    local stat = M.get_stat_data(col, lvl_number)
    if stat then
        return stat[lvl]
    end
    return nil
end

---Clear special stat data if it exists
---@param col number tree number
---@param lvl_number number full level number of the current tree
---@param lvl number real level number from data
function M.clear_special_stat_data(col, lvl_number, lvl)
    local stat = M.get_stat_data(col, lvl_number)
    stat[lvl] = nil
    save.stats()
end

---Set special values for just getting monsters. Sets in the menu
---@param col number tree number
---@param num number monster number. From 1 to 10
---@param value number 
function M.set_just_upd_value(col, num, value)
    if not M.stats.just_upd[col] then
        M.stats.just_upd[col] = {}
    end
    M.stats.just_upd[col][num] = value
    save.stats()
end

---Clear special monsters values
function M.reset_just_upd_value()
    M.stats.just_upd = {}
    save.stats()
end

---Clear all signatures from payments
function M.clear_signatures()
    if html5 then
        local payment
        for i = 1, #M.stats.payments do
            payment = M.stats.payments[i]
            if payment and payment.data and payment.data.signature then
                payment.data.signature = nil
            end
        end
        save.stats()
    end
end

---Save payment data
---@param item table
function M.save_payment(item)
    if html5 and item and item.data then
        item.data.signature = nil
    end
    M.stats.payments[#M.stats.payments + 1] = item
    save.stats()
end

return M
