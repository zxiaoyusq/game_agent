local M = {}

local cfg = require "modules.onet.config"
local level_info = require ("modules.save_data.user_data").level.info
local msgs = require "modules.msgs"
local data = require "modules.data"
local formats = require "modules.utils.formats"
local ui_animate = require "modules.ui.ui_animate"
local snd = require "modules.sounds.snd"

local max_bar
local V3_ZERO = vmath.vector3(0, 0, 0)

local function on_level_restart(self)
  self.ui_progress_bar:set_to(1)
  self.ui_txt_counter:set_to(formats.second_string_min(level_info.time_in_bar))
  self.ui_img_key:set_to(2)
  self.ui_img_chest:set_to(2)
  self.is_timer_on = nil
end

local function update_bar(self, message)
  local time = math.floor(message.time_in_bar) < 0 and 0 or math.floor(message.time_in_bar)
  local time_str = formats.second_string_min(time)
  if time_str ~= self.ui_txt_counter.last_value then
    self.ui_txt_counter:set_to(formats.second_string_min(time))
  end

  local scale = 1 / max_bar * message.time_in_bar
  if self.ui_progress_bar.last_value == scale then
    return
  end
  if self.ui_progress_bar.last_value >= self.key_coef and scale < self.key_coef then
    self.ui_img_key:set_to(1)
  elseif self.ui_progress_bar.last_value >= self.chest_bar_coef and scale < self.chest_bar_coef then
    self.ui_img_chest:set_to(1)
  elseif self.ui_progress_bar.last_value >= self.gold_bar_coef and scale < self.gold_bar_coef then
    self.ui_img_gold:set_to(1)
  elseif self.ui_progress_bar.last_value < self.key_coef and scale >= self.key_coef then
    self.ui_img_key:set_to(2)
    self.ui_img_key:bounce()
    gui.set_position(self.fx_star_show, self.ui_img_key.last_pos)
    gui.play_particlefx(self.fx_star_show)
    snd.play_snd(snd.data.SND.game_get_star)
  elseif self.ui_progress_bar.last_value < self.chest_bar_coef and scale >= self.chest_bar_coef then
    self.ui_img_chest:set_to(2)
    self.ui_img_chest:bounce()
    gui.set_position(self.fx_star_show, self.ui_img_chest.last_pos)
    gui.play_particlefx(self.fx_star_show)
    snd.play_snd(snd.data.SND.game_get_star)
  elseif self.ui_progress_bar.last_value <= self.gold_bar_coef and scale >= self.gold_bar_coef then
    self.ui_img_gold:set_to(2)
    self.ui_img_gold:bounce()
    gui.set_position(self.fx_star_show, self.ui_img_gold.last_pos)
    gui.play_particlefx(self.fx_star_show)
    snd.play_snd(snd.data.SND.game_get_star)
  end
  self.ui_progress_bar:set_to(scale)
  if message.time_in_bar == max_bar then
    self.ui_txt_counter:bounce()
  end

  if message.pos then
    self.last_used_time_field = self.last_used_time_field + 1
    self.last_used_time_field = self.last_used_time_field > #self.img_bunus_time and 1 or self.last_used_time_field
    local img_bunus_time = self.img_bunus_time[self.last_used_time_field]
    gui.set_color(img_bunus_time, cfg.BAR_MULT_COLORS[message.mult_num])
    gui.set_position(img_bunus_time, message.pos)
    gui.set_scale(img_bunus_time, V3_ZERO)
    ui_animate.bounce(self, img_bunus_time, cfg.BONUS_TIME_BOUNCE_TO, nil,
    data.CFG.ADD_TIME_ICON_SHOW_TIME, gui.EASING_OUTBACK, nil, data.CFG.TILE_HIDE_TIME)
  end
end

function M.init(self)
  local key_bar = data.BALANCE.SCORE[level_info.lvl_col][level_info.lvl_num].key
  local chest_bar = data.BALANCE.SCORE[level_info.lvl_col][level_info.lvl_num].chest
  local gold_bar = data.BALANCE.SCORE[level_info.lvl_col][level_info.lvl_num].gold
  max_bar = data.BALANCE.SCORE[level_info.lvl_col][level_info.lvl_num].max

  self.key_coef = key_bar / max_bar
  self.chest_bar_coef = chest_bar / max_bar
  self.gold_bar_coef = gold_bar / max_bar

  local fill_pos = gui.get_position(self.n_bar_fill)
  local fill_size = gui.get_size(self.n_bar_fill)

  self.img_bunus_time = {}
  for i = 1, data.BALANCE.CONST.rocket_tiles_count do
    self.img_bunus_time[i] = gui.get_node("bunus_time_"..i)
  end
  self.last_used_time_field = 0

  self.ui_img_gold = self.ui_factory:new_image("n_star_1", cfg.BAR_ICO_KEY[cfg.MODE_LEISURE], 2, cfg.BAR_STAR_IN)
  self.ui_img_key = self.ui_factory:new_image("n_star_3", cfg.BAR_ICO_KEY[cfg.MODE_TIME], 2, cfg.BAR_STAR_IN)
  self.ui_img_chest = self.ui_factory:new_image("n_star_2", cfg.BAR_ICO_KEY[cfg.MODE_TIME], 2, cfg.BAR_STAR_IN)

  local key_pos = gui.get_position(self.ui_img_key.node)
  key_pos.x = fill_pos.x + fill_size.x * self.key_coef
  self.ui_img_key:set_pos(key_pos)

  local chest_pos = gui.get_position(self.ui_img_chest.node)
  chest_pos.x = fill_pos.x + fill_size.x * self.chest_bar_coef
  self.ui_img_chest:set_pos(chest_pos)
  on_level_restart(self)

  local gold_pos = gui.get_position(self.ui_img_gold.node)
  gold_pos.x = fill_pos.x + fill_size.x * self.gold_bar_coef
  self.ui_img_gold:set_pos(gold_pos)
end

function M.update(self, dt)
  update_bar(self, level_info)
end

function M.on_message(self, message_id, message, sender)
  if message_id == msgs.C_BAR_UPDATE then
    update_bar(self, message)
  elseif message_id == msgs.C_RESTART_LEVEL then
    on_level_restart(self)
  end
end

return M
