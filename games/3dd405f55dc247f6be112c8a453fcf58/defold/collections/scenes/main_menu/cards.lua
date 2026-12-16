local M = {}

local msgs = require "modules.msgs"
local cfg = require "modules.onet.config"
local user_data = require "modules.save_data.user_data"
local get_data = require "modules.save_data.get_data"
local data = require "modules.data"
local transactions = require "modules.transactions"
local ui_animate = require "modules.ui.ui_animate"
local snd = require "modules.sounds.snd"
local helper = require "modules.render.helper"
local flow = require "ludobits.m.flow"
local monarch = require "monarch.monarch"
local chest_prizes = require "collections.popups.win_chest.chest_prizes"
local rate_us = require "modules.rate_us"
local push_notif = require "modules.push_notif"

local collection = user_data.collection
local options = user_data.options
local wallet = user_data.wallet

local STRUCT = {
  container = "bkg",
  icon = "monster",
  question = "question_mark",
  back_fx = "monster_back",
  front_fx = "monster_purchase",
  blur = "blur"
}

local PREFIX = "card_"

local function disable_buttons(self, disable)
  if self.btn_play then
    self.btn_play.disabled = disable
  end
  if self.ui_btn_claim then
    self.ui_btn_claim.disabled = disable
  end
  if self.ui_btn_chest then
    self.ui_btn_chest.disabled = disable
  end
end

local function open_all_monsters_start(self)
  flow.start(
    function()
      self.is_lock_input = true
      flow.delay(0.5)
      flow.until_callback(function(cb)
        self.ui_scrolled_box:scroll_to(vmath.vector3(), true, cb)
      end)
      flow.delay(0.2)
      self.ui_scrolled_box:scroll_to(vmath.vector3(-1200, 0, 1), true, nil, 2.6)
      for k, item in pairs(self.cards) do
        gui.play_particlefx(item.front_fx)
        snd.play_snd(snd.data.SND.tree_monster_shine)
        flow.delay(0.4)
      end
      flow.delay(0.2)
      msg.post(msg.url(), msgs.C_CLOSE, {is_open_new_tree = true})
    end
  )
end

local function start_fly_gems(self, pos)
  local count = self.added_gems
  flow.start(
    function()
      msg.post(msgs.PATH_MONEY_BAR, msgs.C_GET_POS)
      flow.until_message(msgs.C_GET_POS)
      for i = 1, count do
        gui.set_position(self.gems_nodes[i], pos)
        gui.set_enabled(self.gems_nodes[i], true)
        gui.set_scale(self.gems_nodes[i], vmath.vector3(0, 0, 1))
        ui_animate.scale_to(self, self.gems_nodes[i], vmath.vector3(1, 1, 1),
          function(_, nd)
            if not (monarch.top() == msgs.POPUP_MAIN_MENU or monarch.top() == msgs.POPUP_TUTORIAL_TIPS) then
                return
            end
            ui_animate.fly_to_x_arc(self, nd, self.top_bar_gems_pos, cfg.CHEST_FLY_KEY_BUY_SPEED,
              function(_, node)
                if not (monarch.top() == msgs.POPUP_MAIN_MENU or monarch.top() == msgs.POPUP_TUTORIAL_TIPS) then
                    return
                end
                gui.set_enabled(node, false)
                msg.post(msgs.PATH_MONEY_BAR, msgs.C_ATTENTION_TO_GEM, {bounce = true, time = 0.1})
                msg.post(msgs.PATH_MONEY_BAR, msgs.C_UPDATE_WALLET, {count = wallet.gems - (count - i), type = "gems", is_set = true})
              end,
            0, gui.EASING_LINEAR)
          end
        , 0.1, 0.2 * i + 0.1, gui.EASING_OUTBACK)
      end
    end)
end

local function fly_monster(self, icon, cb)
  local clone = chest_prizes.get_top(self)
  gui.set_enabled(clone, true)
  local before_pos = gui.get_position(clone)
  local before_parent = gui.get_parent(clone)
  local pos = gui.get_screen_position(icon)
  helper.screen_to_gui(pos, helper.fit)
  local from = vmath.vector3(self.btn_play.pos)
  from.y = from.y + 70
  gui.set_position(clone, from)
  gui.set_parent(clone, self.content)
  gui.set_scale(clone, ui_animate.V3_ZERO)
  ui_animate.scale_to(self, clone, ui_animate.V3_ONE,
    function()
      ui_animate.fly_to(self, clone, pos, 20,
        function()
          ui_animate.scale_to(self, clone, ui_animate.V3_ZERO,
            function()
              start_fly_gems(self, pos)
              gui.set_parent(clone, before_parent)
              gui.set_position(clone, before_pos)
              cb()
            end,
          0.25, 0.1, gui.EASING_INBACK)
        end
      )
    end,
    0.4, 0, gui.EASING_OUTBOUNCE
  )
end

local function open_card(self, param)
  if collection[options.lvl_col][param].lvl == 0 then
    self.added_gems = data.BALANCE.CONST.gems_new_monster
    self.in_new_card = true
  else
    self.added_gems = data.BALANCE.CONST.gems_same_monster
  end
  chest_prizes.create_cards(self, 1, {cards = {{num = param, col = options.lvl_col}}}, chest_prizes.CUSTOM_LAYERS )
  transactions.upgrade_card(options.lvl_col, param,
    function(success, type)
      if success then
        M.hide_tutorial(self)
        local item = self.cards[param]
        if self.attension_timer then
          timer.cancel(self.attension_timer)
        end
        fly_monster(self, item.icon.node,
          function()
            M.update_data(self)
            gui.play_particlefx(item.front_fx)
            snd.play_snd(snd.data.SND.purchase_monster)
            local last_col = get_data.last_opened_col()
            disable_buttons(self, false)

            if self.in_new_card and last_col >= options.lvl_col and get_data.col_reached_lvl(options.lvl_col, 1) then
              open_all_monsters_start(self)
              return
            end
            if get_data.count_opened_card() == 1 and options.lvl_col == 1 and self.in_new_card then
              monarch.show(msgs.POPUP_TUTORIAL_TIPS)
            end
            if self.in_new_card and rate_us.is_need_to_show() then
                rate_us.show_review()
            end
            msg.post(msgs.PATH_COMP, msgs.C_MONSTER_ADDED)
            if push_notif.is_need_to_register() then
              timer.delay(1, false, function()
                push_notif.register_6_h()
                push_notif.register_24_h()
                push_notif.register_key(transactions.get_full_keys_restore_time())
              end)
            end
          end)
      end
    end
  )
end

function M.scroll_to_next_free(self)
  if not self.cards then
      return
  end
  for num, item in ipairs(self.cards) do
    if item.has_free then
      if item.pos.x > helper.config_x / 2 then
        local go_to = vmath.vector3(self.ui_scrolled_box.pos)
        go_to.x = -item.pos.x / 2
        self.ui_scrolled_box:scroll_to(go_to, true,
          function()
            open_card(self, num)
          end
        )
        return
      else
        open_card(self, num)
      end
    end
  end
end

function M.create(self)
  self.cards = {}
  local item
  local count = #data.BALANCE.POWER[options.lvl_col]
  for i = 1, count do
    self.cards[i] = {}
    item = self.cards[i]
    for key, value in pairs(STRUCT) do
      item[key] = PREFIX..i.."/"..value
    end
    item.container = gui.get_node(item.container)
    item.pos = gui.get_position(item.container)
    item.icon = self.ui_factory:new_image(item.icon, nil, "alpha")
    item.question = gui.get_node(item.question)
    item.back_fx = gui.get_node(item.back_fx)
    item.front_fx = gui.get_node(item.front_fx)
    item.blur = gui.get_node(item.blur)
    ui_animate.alpha(self, item.blur, 0.8, nil, 1.5, math.random(), nil, gui.PLAYBACK_LOOP_PINGPONG)
    ui_animate.scale_x_from_to(self, item.blur, 1, 1.05, gui.EASING_LINEAR, 3, gui.PLAYBACK_LOOP_PINGPONG,
    math.random(), gui.PLAYBACK_LOOP_PINGPONG)
    ui_animate.scale_y_from_to(self, item.blur, 1, 1.05, gui.EASING_LINEAR, 3, gui.PLAYBACK_LOOP_PINGPONG,
    math.random(), gui.PLAYBACK_LOOP_PINGPONG)
    gui.play_particlefx(item.back_fx)
  end
  if get_data.collection_has_free(options.lvl_col, options.lvl_col) then
    disable_buttons(self, true)
  end
end

function M.show_tutorial(self)
  if not self._tutor_shown then
    if not get_data.get_tutorial_step_value(cfg.TUTOR_FIRST_LEVEL) then
      self._tutor_shown = true
      local node = self.btn_play.node
      msg.post(msgs.PATH_TUTOR_FINGER, msgs.C_SHOW, {pos = gui.get_screen_position(node)})
      return
    elseif not get_data.get_tutorial_step_value(cfg.TUTOR_BUY_CHEST) and get_data.get_tutorial_step_value(cfg.TUTOR_OPEN_CHEST) then
      self._tutor_shown = true
      local node = self.ui_btn_chest.anim_node
      msg.post(msgs.PATH_TUTOR_FINGER, msgs.C_SHOW, {pos = gui.get_screen_position(node)})
      return
    elseif not get_data.get_tutorial_step_value(cfg.TUTOR_OPEN_CHEST) and options.lvl_col == 1 then
      self._tutor_shown = true
      local node = self.btn_play.node
      msg.post(msgs.PATH_TUTOR_FINGER, msgs.C_SHOW, {pos = gui.get_screen_position(node)})
    end
  end
end

function M.hide_tutorial(self)
  if self._tutor_shown then
    self._tutor_shown = false
    msg.post(msgs.PATH_TUTOR_FINGER, msgs.C_HIDE)
  end
end

function M.update_data(self)
  local col = options.lvl_col
  local lvl, delay
  for num, item in ipairs(self.cards) do
    lvl = collection[col][num].lvl
    if lvl == 0 then
      item.icon:set_color(cfg.BLACK_ICON)
      item.icon:set_to(cfg.get_icon_name(col, num, 1))
      gui.set_enabled(item.question, true)
    else
      item.icon:set_color(cfg.NORMAL_ICON)
      item.icon:set_to(cfg.get_icon_name(col, num, lvl))
      gui.set_enabled(item.question, false)
      delay = math.random()
      ui_animate.fly_by_y(self, item.icon.node, - 5, 3, nil, delay,
      gui.EASING_INOUTSINE, gui.PLAYBACK_LOOP_PINGPONG)
      ui_animate.scale_y_from_to(self, item.icon.node, 1, 0.95, nil, 3, gui.EASING_INOUTSINE,
      delay, gui.PLAYBACK_LOOP_PINGPONG)
    end
    if collection[col][num].free and collection[col][num].free > 0 then
      item.has_free = true
    end
  end
end

function M.on_message(self, message_id, message, sender)
  if message_id == msgs.C_UPDATE_COLLECTION then
    M.update_data(self)
  end
end

return M
