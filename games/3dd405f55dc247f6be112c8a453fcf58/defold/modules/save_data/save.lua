local M = {}

local save_wrapper = require("modules.save_data.save_wrapper")
local user_data = require("modules.save_data.user_data")
local utable = require("modules.utils.utable")
local data = require("modules.data")
local get_data = require("modules.save_data.get_data")
local platform = require("ads_wrapper.platform")
local msgs = require("modules.msgs")
local monarch = require("monarch.monarch")
local app = require("ludobits.m.app")
local verbose = require("modules.save_data.storages.verbose")
local service = require("modules.services.service")
local storage_helper = require("modules.save_data.storages.storage_helper")
local info = require("modules.info")

-- local SAVE_FOLDER_NAME = "PotatoJam_"..string.gsub(sys.get_config("project.title"), "%s+", "")
local SAVE_FOLDER_NAME = "MonsterDuo"
local SAVE_FILE_PREFIX = "PJ_"

local MAX_SAVE_COUNT = 20000000
local CHECK_SAVE_TIME = 60
local TXT_ANOTHER_DEVICE = "txt_another_device"
local TXT_BTN_RELOAD = "txt_btn_reload"

local save_count = nil
local is_save_blocked = false
local is_showed_reload_popup = false
local server_storage

M.remake_old_save_99 = false

M.is_debug = sys.get_engine_info().is_debug

M.OPTIONS = "options"
M.WALLET = "wallet"
M.COLLECTION = "collection"
M.PROGRESS = "progress"
M.STATS = "stats"

M.files = {M.OPTIONS, M.WALLET, M.COLLECTION, M.PROGRESS, M.STATS}
local pre_load_init_functions = {
    [M.COLLECTION] = function()
        local col = user_data[M.COLLECTION]
        for k, v in pairs(data.BALANCE.POWER) do
            if k ~= "ver" then
                for i, _ in ipairs(v) do
                    if not col[k] then
                        col[k] = {}
                    end
                    if not col[k][i] then
                        col[k][i] = {}
                    end
                    local lvl = k == 0 and 1 or 0
                    utable.table_merge_only_new(col[k][i], {lvl = lvl, free = 0})
                end
            end
        end
    end,
    [M.PROGRESS] = function()
        local col = user_data[M.PROGRESS]
        local count = #data.BALANCE.POWER
        utable.table_merge_only_new(col, user_data[M.PROGRESS])
        for i = 0, count do
            if not col[i] then
                col[i] = {}
                utable.table_merge_only_new(col[i], user_data[M.PROGRESS][2])
            end
        end
    end,
    [M.STATS] = function()
        local col = user_data[M.STATS]
        local count = #data.BALANCE.POWER
        utable.table_merge_only_new(col, user_data[M.STATS])
        for i = 0, count do
            if not col[i] then
                col[i] = {}
            end
        end
    end
}

-- TODO remove
local post_load_init_functions = {
    [M.WALLET] = function()
        local wal = user_data[M.WALLET]
        -- if wal.coins then
        --   local col = user_data[M.COLLECTION]
        --   local coins = wal.coins
        --   local card_price
        --   wal.coins = nil
        --   wal.gems = wal.gems * 4
        --   M.remake_old_save_99 = true
        --   for i = 1, #col do
        --     for k, v in pairs(col[i]) do
        --       if v.lvl == 0 then
        --         card_price = data.BALANCE.COST[i][k][0]
        --         if coins >= card_price then
        --           coins = coins - card_price
        --           v.lvl = 1
        --         else
        --           return
        --         end
        --       end
        --     end
        --   end
        -- end
    end,
    [M.PROGRESS] = function()
        -- if M.remake_old_save_99 then
        --   local prog = user_data[M.PROGRESS]
        --   local col = user_data[M.COLLECTION]
        --   for i = 1, #col do
        --     for k, v in pairs(col[i]) do
        --       prog[i].cards_count = prog[i].cards_count + v.lvl
        --     end
        --   end
        -- end
    end
}

local function get_save_count(callback)
    service.get_save_count(function(result, _save_count)
        if result == storage_helper.SUCCESS then
            save_count = _save_count
        end
        if save_count == nil then
            save_count = 0
        end
        if callback then
            timer.delay(0, false, callback) -- For external coroutine
        end
    end)
end

---Records the number of saves
local function set_save_count()
    if service.is_server_available() then
        if save_count ~= nil then
            if save_count > MAX_SAVE_COUNT then
                save_count = 0
            end
            service.set_save_count(save_count)
        end
    end
end

---Checks server `save_count` value. If it is not correct, it blocks the game.
---@param handle number|nil timer handler
---@param success_callback function
local function check_save_count(handle, success_callback)
    if save_count ~= nil then
        service.get_save_count(function(result, _save_count)
            if result == storage_helper.SUCCESS then
                if _save_count ~= nil and save_count < _save_count then
                    if handle ~= nil then
                        timer.cancel(handle)
                    end
                    is_save_blocked = true
                    if not is_showed_reload_popup then
                        is_showed_reload_popup = true
                        timer.delay(1 / 60, true, function(self, new_handle, time_elapsed)
                            if not monarch.is_busy() then
                                timer.cancel(new_handle)
                                info.show({key = TXT_ANOTHER_DEVICE, button_key = TXT_BTN_RELOAD, receiver = msgs.PATH_APP_ENTRY_POINT})
                            end
                        end)
                    end
                else
                    if success_callback then
                        success_callback()
                    end
                    set_save_count()
                end
            end
        end)
    end
end

---Starts game check on different devices
function M.start_check_save()
    if service.is_server_available() then
        local handle = timer.delay(CHECK_SAVE_TIME, true, function(self, handle, time_elapsed)
            check_save_count(handle)
        end)
        app.window.add_listener(function(_self, event, message)
            if event == window.WINDOW_EVENT_FOCUS_GAINED then
                if not is_save_blocked then
                    is_save_blocked = true
                    check_save_count(handle, function()
                        save_count = save_count + 1
                        is_save_blocked = false
                        save_wrapper.save_all()
                    end)
                end
            end
        end)
    end
end

---Called after loaded all data
---@param all_data table all saved data in all available storages
local function on_save_data_loaded(all_data)
    local data = get_data.get_latest_data(all_data)
    for i, name in ipairs(M.files) do
        local save_data = data[name]
        utable.table_merge_only_new(save_data, user_data[name])
        user_data[name] = save_data
        save_wrapper.set(name, save_data)
        --     if post_load_init_functions[name] then
        --         post_load_init_functions[name]()
        --     end
    end
    save_wrapper.save_all()
end

local function save(name, value)
    if not is_save_blocked then
        if save_count ~= nil then
            save_count = save_count + 1
        end
        set_save_count()
        save_wrapper.save(name, value)
    end
end

function M.check_server_saves()
    if not server_storage then
        server_storage = service.get_server_storage()
    end
    if server_storage and platform.is_same(platform.PL_HTML5) then
        if service.is_server_available() and save_count ~= nil then
            save_wrapper.save_all()
            set_save_count()
        else
            service.init_server(function()
                if service.is_server_available() then
                    server_storage.init(SAVE_FOLDER_NAME, SAVE_FILE_PREFIX)
                    get_save_count(function()
                        msg.post(msgs.PATH_APP_ENTRY_POINT, msgs.C_START_SAVE_LISTNER)
                        save_wrapper.add_save_storage(server_storage)
                        save_wrapper.save_all()
                    end)
                end
            end)
        end
    end
end

---Initialized saves
---@param callback function called after load complete
function M.init(callback)
    service.init_save(function()
        save_wrapper.init(service.get_search_storages(), service.get_save_storages(), SAVE_FOLDER_NAME, SAVE_FILE_PREFIX, function()
            if M.is_debug then
                --- Shows usefull info
                save_wrapper.set_verbose_mode(verbose.V_ALL)
                save_wrapper.set_pprint_mode(false)
            end
            for i, name in ipairs(M.files) do
                if pre_load_init_functions[name] then
                    pre_load_init_functions[name]()
                end
                save_wrapper.add_key(name)
            end
            save_wrapper.load(function(all_data)
                on_save_data_loaded(all_data)
                if service.is_server_available() then
                    get_save_count(callback)
                elseif callback then
                    timer.delay(0, false, callback) -- For external coroutine
                end
            end)
        end)
    end)
end

---Clears all saves
function M.clear_all()
    save_wrapper.clear_all()
end

function M.options()
    return save(M.OPTIONS, user_data.options)
end

function M.wallet()
    return save(M.WALLET, user_data.wallet)
end

function M.collection()
    return save(M.COLLECTION, user_data.collection)
end

function M.progress()
    return save(M.PROGRESS, user_data.progress)
end

function M.stats()
    return save(M.STATS, user_data.stats)
end

function M.set_session()
    user_data.stats.sessions = user_data.stats.sessions + 1
    M.stats()
end

return M
