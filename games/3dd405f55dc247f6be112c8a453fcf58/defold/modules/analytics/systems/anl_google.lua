local M = {}

-- local ga = require("googleanalytics.ga")
local user_data = require("modules.save_data.user_data")
local msgs = require("modules.msgs")
local e = require("modules.analytics.events")
local stats_hub = require("modules.save_data.stats_hub")

local track, show_screen

local progress = user_data.progress
local options = user_data.options

local names = {
    [e.FIRST_COMMERCIAL_BREAK] = "On_First_Commercial_Break",
    [e.FIRST_GAME_START] = "On_First_Game_Start",
    [e.LVL_START] = "On_Level_Start",
    [e.LVL_WIN] = "On_Level_Finish",
    [e.LVL_DATA] = "Level_Data",
    [e.SPENT_GEMS] = "Spent_Gems",
    [e.EARN_GEMS] = "Earn_Gems",
    [e.SHOW_AD] = "ad_show",
    [e.IAP] = "IAP",
    [e.TUTOR] = "Complete_Tutorial_Step",
    [e.CHEST_GAME] = "Chest_Game"
}

local screens = {[msgs.SCREEN_GAME] = "GameScreen", [msgs.SCREEN_MAP] = "MapScreen"}

local post = {}

post[e.FIRST_COMMERCIAL_BREAK] = function(event, params)
    track(event, event)
end

post[e.FIRST_GAME_START] = function(event, params)
    track(event, event)
end

post[e.LVL_WIN] = function(event, params)
    local stat = stats_hub.get_stat_data(params.col, params.lvl) or {}
    track(event, e.P.lvl .. params.col .. e.P._ .. params.lvl, e.P.shuffle_show .. e.P._ .. (stat.shuffle_show or 0), stat.shuffle_made or 0)
end

post[e.LVL_START] = function(event, params)
    track(event, e.P.lvl .. params.col .. e.P._ .. params.lvl)
end

post[e.LVL_WIN] = function(event, params)
    local stat = stats_hub.get_stat_data(params.col, params.lvl) or {}
    track(event, e.P.lvl .. params.col .. e.P._ .. params.lvl, e.P.shuffle_show .. e.P._ .. (stat.shuffle_show or 0), stat.shuffle_made or 0)
end

post[e.LVL_DATA] = function(event, params)
    track(event, params.file_name, e.P.shuffle_show .. e.P._ .. (params.shuffle_show or 0), params.shuffle_made or 0)
end

post[e.SPENT_GEMS] = function(event, params)
    track(event, params.type, tostring(params.value))
end

post[e.EARN_GEMS] = function(event, params)
    track(event, params.type, tostring(params.value))
end

post[e.SHOW_AD] = function(event, params)
    track(event, params.type)
end

post[e.IAP] = function(event, params)
    track(event, params.place, tostring(params.item and params.item.ident or params.id), params.item and params.item.price or 0)
end

post[e.TUTOR] = function(event, params)
    track(event, e.T.STEP_ .. params.step .. e.P._ .. params.sub_step)
end

post[e.CHEST_GAME] = function(event, params)
    local col = options.lvl_col
    local lvl = progress[col].amount_lvl
    track(event, e.P.lvl .. col .. e.P._ .. lvl, params.action, params.keys)
end

function M.init(is_debug)
    if is_debug then
        track = function(category, action, label, value)
            print("GOOGLE_ANL_EVENT_TRACK: category: " .. category .. " | action: " .. action .. " | label: " .. (label or "nil") .. " | value: " ..
                      (value or "nil"))
        end
        show_screen = function(screen)
            print("GOOGLE_ANL_SCREEN: ", screen)
        end
    elseif ga then
        track = ga.get_default_tracker().event
        show_screen = ga.get_default_tracker().screenview
    else
        track = function() end
        show_screen = function() end
    end
end

function M.post(event, params)
    local name = names[event]
    if name then
        post[event](name, params)
    end
end

function M.screen(screen)
    screen = screens[screen] or nil
    if screen then
        show_screen(screen)
    end
end

return M
