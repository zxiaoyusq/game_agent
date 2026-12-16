local user_data = require "modules.save_data.user_data"
local msgs = require "modules.msgs"
local data = require "modules.data"
local omsgs = require "modules.onet.omsgs"
local monarch = require "monarch.monarch"
local ads = require "modules.ads"

local level_info = user_data.level.info

local M = {}

local bar_update_data = {}

function M.init(self)
  level_info.total_time = 0
  level_info.time_in_bar = data.BALANCE.SCORE[level_info.lvl_col][level_info.lvl_num].max
end

function M.show_no_time(self)
  self.end_game = true
  msg.post(msgs.PATH_GAME_LOGIC, msgs.C_SHOW_END_POPUP, {popup = msgs.POPUP_NO_TIME, not_hide_panel = true})
end

function M.update(self, dt)
  if not self.end_game and self.is_timer_on and not ads.is_showing_now then
    level_info.time_in_bar = level_info.time_in_bar - dt
    if level_info.time_in_bar < - 1 then
      M.show_no_time(self)
    end
  end
end

function M.match2tiles(self, response)
  if response.speed_factor == 0 then
    return
  end

  local mult_num = response.speed_factor
  local add_time = data.BALANCE.CONST.time_per_match * data.BALANCE.CONST.time_mult_step[mult_num]
  local time_in_bar = level_info.time_in_bar + add_time
  local full_bar_size = data.BALANCE.SCORE[level_info.lvl_col][level_info.lvl_num].max
  if time_in_bar >= full_bar_size then
    time_in_bar = full_bar_size
  end
  level_info.time_in_bar = time_in_bar

  level_info.total_time = level_info.total_time + add_time

  bar_update_data.time = add_time
  bar_update_data.pos = response.clicked_tiles[2].pos
  bar_update_data.total_time = level_info.total_time
  bar_update_data.mult_num = mult_num
  bar_update_data.time_in_bar = time_in_bar
  msg.post(msgs.PATH_GAME_UI, msgs.C_BAR_UPDATE, bar_update_data)
end

function M.on_message(self, message_id, message)
  if message_id == omsgs.ADD_TIME then
    self.end_game = false
    self.is_timer_on = nil
    level_info.time_in_bar = message.time
  elseif message_id == omsgs.ROCKET then
    self.is_timer_on = false
  elseif self.is_timer_on ~= nil then
    if message_id == monarch.FOCUS.LOST then
      self.is_timer_on = false
    elseif message_id == monarch.FOCUS.GAINED then
      self.is_timer_on = true
    end
  end
end

function M.move_handler(self, message_id, response)
  if response.command == omsgs.ADD_FRAME_TO_TILE then
    self.is_timer_on = true
  end
end

function M.get_win_popup()
  local chest_bar_time = data.BALANCE.SCORE[level_info.lvl_col][level_info.lvl_num].chest
  if level_info.time_in_bar >= chest_bar_time then
    local key_bar_time = data.BALANCE.SCORE[level_info.lvl_col][level_info.lvl_num].key
    return {is_key = level_info.time_in_bar >= key_bar_time, next = msgs.POPUP_WIN_CHEST}
  else
    return {next = msgs.POPUP_WIN}
  end
end

return M
