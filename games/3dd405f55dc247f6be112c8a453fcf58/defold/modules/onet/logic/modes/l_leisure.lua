local user_data = require "modules.save_data.user_data"
local msgs = require "modules.msgs"
local data = require "modules.data"

local level_info = user_data.level.info

local M = {}

local bar_update_data = {}

function M.init(self)
  level_info.total_score = 0
  level_info.score_in_bar = 0
end

function M.match2tiles(self, response)
  if response.speed_factor == 0 then
    return
  end

  local mult_num = response.speed_factor
  local type = response.clicked_tiles[1].type
  local card_power = data.BALANCE.POWER[type.col] and data.BALANCE.POWER[type.col][type.num][type.lvl] or 0
  local add_score = card_power * data.BALANCE.CONST.time_mult_step[mult_num]
  local score_in_bar = level_info.score_in_bar + add_score
  local full_bar_size = data.BALANCE.SCORE[level_info.lvl_col][level_info.lvl_num].max
  if score_in_bar >= full_bar_size then
    score_in_bar = full_bar_size
  end
  level_info.score_in_bar = score_in_bar

  level_info.total_score = level_info.total_score + add_score

  bar_update_data.score = add_score
  bar_update_data.total_score = level_info.total_score
  bar_update_data.score_in_bar = score_in_bar
  bar_update_data.mult_num = mult_num
  bar_update_data.pos = response.clicked_tiles[2].pos
  msg.post(msgs.PATH_GAME_UI, msgs.C_BAR_UPDATE, bar_update_data)
end

function M.get_win_popup()
  local chest_bar_score = data.BALANCE.SCORE[level_info.lvl_col][level_info.lvl_num].chest
  if level_info.total_score >= chest_bar_score then
    local key_bar_score = data.BALANCE.SCORE[level_info.lvl_col][level_info.lvl_num].key
    return {is_key = level_info.total_score >= key_bar_score, next = msgs.POPUP_WIN_CHEST}
  else
    return {next = msgs.POPUP_WIN}
  end
end

return M
