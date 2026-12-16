local M = {}

local user_data = require "modules.save_data.user_data"

function M.col_reached_lvl(col, lvl, castom_data)
    local data = castom_data or user_data
    local cl = data.collection[col]
    local max = #cl
    for i = 1, max do
        if cl[i].lvl < lvl then
            return false
        end
    end
    return true
end

function M.collection_has_free(from_col, to_col, castom_data)
    local data = castom_data or user_data
    local cl, max
    for col = from_col, to_col do
        cl = data.collection[col]
        max = #data.collection[col]
        for i = 1, max do
            if cl[i].free > 0 then
                return true
            end
        end
    end
    return false
end

function M.has_free_card(castom_data)
    local data = castom_data or user_data
    local has = M.collection_has_free(1, #data.collection)
    return has
end

function M.last_opened_col(castom_data)
    local data = castom_data or user_data
    local collection = data.collection
    for i = 0, #collection do
        for k, v in pairs(collection[i]) do
            if v.lvl == 0 then
                return i
            end
        end
    end
    return #collection
end

function M.collection_count_opened_card(col, castom_data)
    local data = castom_data or user_data
    local collection = data.collection
    local count = 0
    for k, v in pairs(collection[col]) do
        if v.lvl > 0 then
            count = count + 1
        end
    end
    return count
end

function M.count_opened_card(castom_data)
    local data = castom_data or user_data
    local collection = data.collection
    local count = 0
    for i = 1, #collection do
        count = count + M.collection_count_opened_card(i)
    end
    return count
end

function M.get_tutorial_step_value(step, castom_data)
    local data = castom_data or user_data
    return data.progress.tutorial_steps_done[step]
end

function M.total_levels(castom_data)
    local data = castom_data or user_data
    local progress = data.progress
    local sum = 0
    local count = #progress
    for i = 1, count do
        sum = sum + progress[i].amount_lvl
    end
    return sum
end

---Checks valid data
---@param data table user_data
---@return boolean is_valid
function check_data_valid(data)
    return data and data.options and data.wallet and data.collection and data.progress and data.stats and next(data.options) and next(data.wallet) and
               next(data.collection) and next(data.progress) and next(data.stats)
end

---Checks all available data and find latest data. Returns user_data
---@param all_data table all saved data in all available starages 
---@return table
function M.get_latest_data(all_data)
    if #all_data == 1 and all_data[1].data then
        return all_data[1].data
    end
    local current
    local data = nil
    for i, all in ipairs(all_data) do
        current = all.data
        if check_data_valid(current) and
            (data == nil or 
            M.total_levels(data) < M.total_levels(current) or 
            M.total_levels(data) == M.total_levels(current) and data.stats.sessions < current.stats.sessions) then
            data = current
        end
    end
    if data == nil then
        data = user_data
    end
    return data
end

return M
