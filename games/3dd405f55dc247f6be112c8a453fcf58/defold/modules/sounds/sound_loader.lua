local reszip = require("liveupdate_reszip.reszip")
local snd = require("modules.sounds.snd")
local msgs = require("modules.msgs")
local debug_log = require("modules.debug.debug_log")

local RES_ZIP_NAME = sys.get_config("liveupdate_reszip.filename", "resources.zip")
local RES_WEB_PATH = (html5 and RES_ZIP_NAME) or ("http://localhost:8080/" .. RES_ZIP_NAME)

local LIVE_SOUNDS_PROXY_URL = msg.url("main_loader:/live_update#live_sounds_proxy")
local LOAD = hash("load")
local PROXY_LOADED = hash("proxy_loaded")
local LIVE_SOUNDS_PATH = "live_sounds:/"
local MISSING_DELAY = 1
local MAX_ATTEMPTS_COUNT = 10

local M = {}

local function log_error(self, err)
    print("ERROR: " .. tostring(err))
    debug_log.send_log({message = "ERROR: " .. tostring(err), level = "info"})
end

---Show loader in the bottom right corner
---@param self userdata
local function show_loader(self)
    if html_loader and not self.is_loader_showed then
        self.is_loader_showed = true
        html_loader.show()
    end
end

---hide loader in the bottom right corner
---@param self userdata
local function hide_loader(self)
    if html_loader and self.is_loader_showed then
        self.is_loader_showed = false
        html_loader.hide()
    end
end

---Set progress value to loader
---@param value number
local function set_progress(value)
    if html_loader then
        html_loader.set_progress(value)
    end
end

---Called when some sounds load
---@param self userdata
---@param loaded number already loaded data
---@param total number all data to load
local function http_loading_progress_handler(self, loaded, total)
    set_progress(loaded / total * 100)
end

local function on_error(self, err)
    log_error(self, err)
    timer.delay(MISSING_DELAY, false, function(self, handle)
        M.load_sounds(self)
    end)
    if html_loader then
        html_loader.set_text("Loading error")
    end
end

local function start_load(self, missing_resources)
    show_loader(self)
    reszip.request_and_load_zip(RES_WEB_PATH, missing_resources, function(self, err)
        if not err then
            local missing_resources = collectionproxy.missing_resources(LIVE_SOUNDS_PROXY_URL)
            if next(missing_resources) == nil then
                hide_loader(self)
                msg.post(LIVE_SOUNDS_PROXY_URL, LOAD)
                reszip.clear_cache()
            else -- Not all resources are loaded
                M.load_sounds(self)
            end
        else
            on_error(self, err)
        end
    end, http_loading_progress_handler)
end

---Start load sounds using live update
---@param self userdata
function M.load_sounds(self)
    if self.attempt > MAX_ATTEMPTS_COUNT then
        hide_loader(self)
        log_error(self, "Sounds not loaded. Maximum number of attempts exceeded")
        return
    end
    local missing_resources = collectionproxy.missing_resources(LIVE_SOUNDS_PROXY_URL)
    if next(missing_resources) ~= nil then
        self.attempt = self.attempt + 1
        start_load(self, missing_resources)
    else
        msg.post(LIVE_SOUNDS_PROXY_URL, LOAD)
    end
end

---Check if need to start music after loading data
---@param self userdata
local function check_music_play(self)
    if not snd.is_blocked and not snd.current_music_track then
        snd.fade_in_and_play_msc(snd.data.MSC.track)
    end
end

function M.init(self)
    self.attempt = 1
    snd.set_live_sounds_path(LIVE_SOUNDS_PATH)
    snd.init()
    M.load_sounds(self)
end

function M.on_message(self, message_id, message, sender)
    if message_id == PROXY_LOADED and sender == LIVE_SOUNDS_PROXY_URL then
        snd.all_sounds_loaded()
        msg.post(sender, msgs.ENABLE)
        check_music_play(self)
    end
end

return M
