local M = {}

local data = require "modules.data"
local user_data = require "modules.save_data.user_data"
local msgs = require "modules.msgs"
local cfg = require "modules.onet.config"
local ui_animate = require "modules.ui.ui_animate"
local snd = require "modules.sounds.snd"

local level_info = user_data.level.info
local V3_ZERO = vmath.vector3(0, 0, 0)

local max_bar

local function on_level_restart(self)
  self.ui_img_key:set_to(1)
  self.ui_img_chest:set_to(1)
end

local function update_bar(self, message)
  if message.score > 0 then
    self.ui_txt_counter:animate_to(message.total_score)

    local scale = 1 / max_bar * message.score_in_bar
    if self.ui_progress_bar.last_value ~= scale then
      self.ui_progress_bar:start_progress_to(scale, data.CFG.TIME_BAR_CHANGE_SCORE_SPEED,
        function(_, value)
          if value == self.key_coef then
            self.ui_img_key:bounce()
            self.ui_img_key:set_to(2)
            gui.set_position(self.fx_star_show, self.ui_img_key.last_pos)
            gui.play_particlefx(self.fx_star_show)
            snd.play_snd(snd.data.SND.game_get_star)
          elseif value == self.chest_bar_coef then
            self.ui_img_chest:bounce()
            self.ui_img_chest:set_to(2)
            gui.set_position(self.fx_star_show, self.ui_img_chest.last_pos)
            gui.play_particlefx(self.fx_star_show)
            snd.play_snd(snd.data.SND.game_get_star)
          elseif value == self.gold_bar_coef then
            self.ui_img_gold:bounce()
            self.ui_img_gold:set_to(2)
            gui.set_position(self.fx_star_show, self.ui_img_gold.last_pos)
            gui.play_particlefx(self.fx_star_show)
            snd.play_snd(snd.data.SND.game_get_star)
          end
        end,
        {self.key_coef, self.chest_bar_coef, self.gold_bar_coef}
      )
    end
  end
end

local function match2ui_reaction(self, message)
  local pos_from = message.pos
  if pos_from and message.score > 0 then
    self.last_used_score_field = self.last_used_score_field + 1
    self.last_used_score_field = self.last_used_score_field > #self.score_field and 1 or self.last_used_score_field
    local score_field = self.score_field[self.last_used_score_field]
    gui.set_color(score_field, cfg.BAR_MULT_COLORS[message.mult_num])
    gui.set_text(score_field, message.score)
    gui.set_position(score_field, message.pos)
    gui.set_scale(score_field, V3_ZERO)
    ui_animate.bounce(self, score_field, cfg.SCORES_BOUNCE_TO, nil,
    data.CFG.ADD_TIME_ICON_SHOW_TIME, gui.EASING_OUTBACK, nil, data.CFG.TILE_HIDE_TIME)
    self.flying_particle:fly_to(pos_from, data.CFG.SCORE_PARTICLE_SPEED,
      function()
        update_bar(self, message)
      end
    )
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

  self.score_field = {}
  for i = 1, data.BALANCE.CONST.rocket_tiles_count do
    self.score_field[i] = gui.get_node("scores_"..i)
  end
  self.last_used_score_field = 0

  self.ui_img_gold = self.ui_factory:new_image("n_star_1", cfg.BAR_ICO_KEY[cfg.MODE_LEISURE], 1, cfg.BAR_STAR_IN)
  self.ui_img_key = self.ui_factory:new_image("n_star_3", cfg.BAR_ICO_KEY[cfg.MODE_LEISURE], 1, cfg.BAR_STAR_IN)
  self.ui_img_chest = self.ui_factory:new_image("n_star_2", cfg.BAR_ICO_KEY[cfg.MODE_LEISURE], 1, cfg.BAR_STAR_IN)

  local key_pos = gui.get_position(self.ui_img_key.node)
  key_pos.x = fill_pos.x + fill_size.x * self.key_coef
  self.ui_img_key:set_pos(key_pos)

  local chest_pos = gui.get_position(self.ui_img_chest.node)
  chest_pos.x = fill_pos.x + fill_size.x * self.chest_bar_coef
  self.ui_img_chest:set_pos(chest_pos)

  local gold_pos = gui.get_position(self.ui_img_gold.node)
  gold_pos.x = fill_pos.x + fill_size.x * self.gold_bar_coef
  self.ui_img_gold:set_pos(gold_pos)
end

function M.on_message(self, message_id, message, sender)
  if message_id == msgs.C_BAR_UPDATE then
    match2ui_reaction(self, message)
  elseif message_id == msgs.C_RESTART_LEVEL then
    on_level_restart(self)
  end
end

return M
