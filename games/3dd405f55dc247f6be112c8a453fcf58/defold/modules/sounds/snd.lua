local M = {}

M.data = require "modules.sounds.sound_data"

M.is_gate_on = false

M.is_sound_on = true
M.is_music_on = true

M.is_blocked = false

M.GROUP_MUSIC = hash("music")
M.GROUP_SOUND = hash("sound")

M.GATE_TIME = 0.3

M.current_music_track = nil

local gates = nil
local TABLE = "table"
local STANDART_GAIN_TIME = 0.7

local LIVE_SOUNDS = "main_loader:/live_sounds/"
local SOUNDS = "main_loader:/sounds/"

local function get_name(value, name)
    if value.loaded then
        return SOUNDS .. name
    end
    return LIVE_SOUNDS .. name
end

local function set_paths(sound_data)
    for k, value in pairs(sound_data) do
        if type(value.snd) == TABLE then
            value.is_random = true
            for i = 1, #value.snd do
                value.snd[i] = get_name(value, value.snd[i])
            end
        else
            value.snd = get_name(value, value.snd)
            value.name = hash(value.snd)
        end
    end
end

function M.set_live_sounds_path(path)
    LIVE_SOUNDS = path
end

function M.all_sounds_loaded()
    for k, value in pairs(M.data.SND) do
        value.loaded = true
    end
    for k, value in pairs(M.data.MSC) do
        value.loaded = true
    end
end

function M.init()
  gates = {}
  set_paths(M.data.SND)
  set_paths(M.data.MSC)
end

local function play_sound(path, snd)
  if path == nil or gates[snd.name] or M.is_blocked then
    return
  end
  if not snd.prop then
    sound.play(path)
  else
    sound.play(path, snd.prop)
  end
  gates[snd.name] = true
  timer.delay(snd.gate_time or M.GATE_TIME, false, function() gates[snd.name] = nil end)
end

function M.play_snd(snd)
  if not M.is_sound_on or snd == nil or not snd.loaded then
    return
  end
  if not snd.is_random then
    play_sound(snd.snd, snd)
  else
    play_sound(snd.snd[math.random(1, #snd.snd)], snd)
  end
end

function M.fade_in_and_play_msc(snd, time)
  if not M.is_music_on or M.is_blocked or not snd.loaded then
    return
  end
  local path
  if not snd.is_random then
    path = snd.snd
  else
    path = snd.snd[math.random(1, #snd.snd)]
  end
  sound.set_gain(path, 0)  
  sound.stop(M.current_music_track)
  M.current_music_track = path
  sound.play(path)
  local gain = 0
  time = time or STANDART_GAIN_TIME
  local step = 1 / (60 * time)
  timer.delay(1 / 60, true,
    function(self, handle)
      gain = gain + step
      if gain < 1 then
        sound.set_gain(path, gain)
      else
        sound.set_gain(path, 1)
        timer.cancel(handle)
      end
    end
  )
end

function M.fade_out_and_stop_music(path, time)
  if not M.is_music_on then
    return
  end
  path = path or M.current_music_track
  if path then
    local gain = 1
    time = time or STANDART_GAIN_TIME
    local step = 1 / (60 * time)
    timer.delay(1 / 60, true,
      function(self, handle)
        gain = gain - step
        if gain > 0 then
          sound.set_gain(path, gain)
        else
          sound.stop(path)
          timer.cancel(handle)
        end
      end
    )
  end
end

function M.turn_music(is_on, is_ignore_gain)
  M.is_music_on = is_on
  if M.current_music_track then
    sound.stop(M.current_music_track)
  end
  if not is_ignore_gain then
    local num = is_on and 1 or 0
    sound.set_group_gain(M.GROUP_MUSIC, num)
    if is_on then
      M.fade_in_and_play_msc(M.data.MSC.track)
    end
  end
end

function M.turn_sound(is_on, is_ignore_gain)
  M.is_sound_on = is_on
  if not is_ignore_gain then
    local num = is_on and 1 or 0
    sound.set_group_gain(M.GROUP_SOUND, num)
  end
end

---Mutes all sound groups.
function M.off_all()
    sound.set_group_gain(M.GROUP_SOUND, 0)
    sound.set_group_gain(M.GROUP_MUSIC, 0)
end

---Unmutes sound groups if the user has turned on music and sounds.
function M.on_all()
    if M.is_sound_on then
        sound.set_group_gain(M.GROUP_SOUND, 1)
    end
    if M.is_music_on then
        sound.set_group_gain(M.GROUP_MUSIC, 1)
    end
end

return M
