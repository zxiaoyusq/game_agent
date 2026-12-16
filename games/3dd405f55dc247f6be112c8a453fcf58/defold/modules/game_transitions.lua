local M = {}

local transitions = require "monarch.transitions.gui"
local data = require "modules.data"
local snd = require "modules.sounds.snd"

M.POPUP_TO_POPUP = "popup_to_popup"
M.CLOSE_POPUP_TO_POPUP = "close_popup_to_popup"

function M.create_transaction(self, container_node_name)
  local node = gui.get_node(container_node_name)
  self.transition = transitions.create(node)
  return node
end

function M.fade_in_popup(self, delay)
  delay = delay or 0
  self.transition
  .show_in(transitions.fade_in, gui.EASING_LINEAR, data.CFG.SCR_TRANSITION_TIME, delay)
  .show_out(transitions.fade_out, gui.EASING_LINEAR, data.CFG.SCR_TRANSITION_TIME, 0)
  .back_in(transitions.fade_in, gui.EASING_LINEAR, data.CFG.SCR_TRANSITION_TIME, 0)
  .back_out(transitions.fade_out, gui.EASING_LINEAR, data.CFG.SCR_TRANSITION_TIME, 0)
end

function M.standart(self, delay_before, duration)
  delay_before = delay_before or 0
  duration = duration or data.CFG.SCR_TRANSITION_TIME
  self.transition
  .show_in(
    function(node, from, easing, duration, delay, cb)
      transitions.slide_in_bottom(node, from, easing, duration, delay, cb)
      snd.play_snd(snd.data.SND.popup_open)
    end, gui.EASING_OUTQUAD, duration, delay_before)
  .show_out(transitions.slide_out_bottom, gui.EASING_INQUAD, duration, 0)
  .back_in(transitions.slide_in_bottom, gui.EASING_OUTQUAD, duration, 0)
  .back_out(
    function(node, from, easing, duration, delay, cb)
      transitions.slide_out_bottom(node, from, easing, duration, delay, cb)
      snd.play_snd(snd.data.SND.popup_close)
    end, gui.EASING_INQUAD, duration, 0)
end

function M.top(self, container_node_name, order_layer)
  self.transition
  .show_in(
    function(node, from, easing, duration, delay, cb)
      transitions.slide_in_top(node, from, easing, duration, delay, cb)
      snd.play_snd(snd.data.SND.popup_open)
    end,
  gui.EASING_OUTQUAD, data.CFG.SCR_TRANSITION_TIME, 0)
  .show_out(transitions.slide_out_top, gui.EASING_INQUAD, data.CFG.SCR_TRANSITION_TIME, 0)
  .back_in(transitions.slide_in_top, gui.EASING_OUTQUAD, data.CFG.SCR_TRANSITION_TIME, 0)
  .back_out(
    function(node, from, easing, duration, delay, cb)
      transitions.slide_out_top(node, from, easing, duration, delay, cb)
      snd.play_snd(snd.data.SND.popup_close)
    end,
  gui.EASING_INQUAD, data.CFG.SCR_TRANSITION_TIME, 0)
end

function M.bottom(self)
    self.transition
    .show_in(
      function(node, from, easing, duration, delay, cb)
        transitions.slide_in_bottom(node, from, easing, duration, delay, cb)
        snd.play_snd(snd.data.SND.popup_open)
      end,
    gui.EASING_OUTQUAD, data.CFG.SCR_TRANSITION_TIME, 0)
    .show_out(transitions.slide_out_bottom, gui.EASING_INQUAD, data.CFG.SCR_TRANSITION_TIME, 0)
    .back_in(transitions.slide_in_bottom, gui.EASING_OUTQUAD, data.CFG.SCR_TRANSITION_TIME, 0)
    .back_out(
      function(node, from, easing, duration, delay, cb)
        transitions.slide_out_bottom(node, from, easing, duration, delay, cb)
        snd.play_snd(snd.data.SND.popup_close)
      end,
    gui.EASING_INQUAD, data.CFG.SCR_TRANSITION_TIME, 0)
  end

function M.top_bar(self, container_node_name, order_layer)
  self.transition
  .show_in(transitions.slide_in_top, gui.EASING_OUTQUAD, data.CFG.SCR_TRANSITION_TIME, 0)
  .show_out(transitions.slide_out_top, gui.EASING_INQUAD, data.CFG.SCR_TRANSITION_TIME, 0)
  .back_in(transitions.slide_in_top, gui.EASING_OUTQUAD, data.CFG.SCR_TRANSITION_TIME, 0)
  .back_out(transitions.slide_out_top, gui.EASING_INQUAD, data.CFG.SCR_TRANSITION_TIME, 0)
end

function M.popup_to_popup(self)
  self.transition
  .show_in(
    function(node, from, easing, duration, delay, cb)
      transitions.slide_in_right(node, from, easing, duration, delay, cb)
      snd.play_snd(snd.data.SND.popup_scroll)
    end,
  gui.EASING_OUTQUAD, data.CFG.SCR_TRANSITION_TIME_NEXT_POPUP, 0)
  .show_out(transitions.slide_out_bottom, gui.EASING_INQUAD, data.CFG.SCR_TRANSITION_TIME, 0)
  .back_in(transitions.slide_in_right, gui.EASING_OUTQUAD, data.CFG.SCR_TRANSITION_TIME_NEXT_POPUP, 0)
  .back_out(
    function(node, from, easing, duration, delay, cb)
      transitions.slide_out_bottom(node, from, easing, duration, delay, cb)
      snd.play_snd(snd.data.SND.popup_close)
    end,
  gui.EASING_INQUAD, data.CFG.SCR_TRANSITION_TIME, 0)
end

function M.close_popup_to_popup(self)
  self.transition
  .show_out(transitions.slide_out_left, gui.EASING_INQUAD, data.CFG.SCR_TRANSITION_TIME, 0)
  .back_out(transitions.slide_out_left, gui.EASING_INQUAD, data.CFG.SCR_TRANSITION_TIME, 0)
end

function M.game_top_menu_revert(self)
  self.transition
  .show_in(transitions.slide_out_top, gui.EASING_OUTQUAD, data.CFG.SCR_TRANSITION_TIME, 0)
  .show_out(transitions.slide_in_top, gui.EASING_INQUAD, data.CFG.SCR_TRANSITION_TIME, 0)
  .back_in(transitions.slide_out_top, gui.EASING_OUTQUAD, data.CFG.SCR_TRANSITION_TIME, 0)
  .back_out(transitions.slide_in_top, gui.EASING_INQUAD, data.CFG.SCR_TRANSITION_TIME, 0)
end

function M.game_top_menu_revert_fast_do_not_hide(self)
  self.transition
  .show_in(transitions.slide_out_top, gui.EASING_INQUAD, data.CFG.SCR_TRANSITION_TIME, 0)
  .show_out(transitions.slide_in_top, gui.EASING_OUTQUAD, 0, 0)
  .back_in(transitions.slide_out_top, gui.EASING_INQUAD, data.CFG.SCR_TRANSITION_TIME, 0)
  .back_out(transitions.slide_in_top, gui.EASING_OUTQUAD, 0, 0)
end

function M.fast_show(self)
  self.transition
  .show_in(transitions.slide_in_top, gui.EASING_INQUAD, 0, 0)
  .show_out(transitions.slide_out_bottom, gui.EASING_INQUAD, data.CFG.SCR_TRANSITION_TIME, 0)
  .back_in(transitions.slide_in_top, gui.EASING_INQUAD, 0, 0)
  .back_out(
    function(node, from, easing, duration, delay, cb)
      transitions.slide_out_bottom(node, from, easing, duration, delay, cb)
      snd.play_snd(snd.data.SND.popup_close)
    end,
  gui.EASING_INQUAD, data.CFG.SCR_TRANSITION_TIME, 0)
end

function M.no_time(self)
  self.transition
  .show_in(transitions.slide_in_top, gui.EASING_INQUAD, 0, 0)
  .show_out(transitions.slide_out_bottom, gui.EASING_INQUAD, 0, 0)
  .back_in(transitions.slide_in_top, gui.EASING_INQUAD, 0, 0)
  .back_out(transitions.slide_out_bottom, gui.EASING_INQUAD, 0, 0)
end

function M.game_top_menu(self)
  self.transition
  .show_in(transitions.slide_in_top, gui.EASING_OUTQUAD, data.CFG.SCR_TRANSITION_TIME, 0)
  .show_out(transitions.slide_out_top, gui.EASING_INQUAD, data.CFG.SCR_TRANSITION_TIME, 0)
  .back_in(transitions.slide_in_top, gui.EASING_OUTQUAD, data.CFG.SCR_TRANSITION_TIME, 0)
  .back_out(transitions.slide_out_top, gui.EASING_INQUAD, data.CFG.SCR_TRANSITION_TIME, 0)
end

function M.fast_hide(self)
  self.transition
  .show_in(transitions.slide_in_top, gui.EASING_INQUAD, 0, 0)
  .show_out(transitions.slide_out_bottom, gui.EASING_INQUAD, 0, 0)
  .back_in(transitions.slide_in_top, gui.EASING_INQUAD, 0, 0)
  .back_out(transitions.slide_out_bottom, gui.EASING_INQUAD, 0, 0)
end

function M.create_well_done(self, node_name)
  self.transition = transitions.create(gui.get_node(node_name))
  .show_in(transitions.scale_in, gui.EASING_OUTBACK, data.CFG.SCR_TRANSITION_TIME, 0)
  .show_out(transitions.scale_out, gui.EASING_INBACK, data.CFG.SCR_TRANSITION_TIME, 0)
  .back_in(transitions.scale_in, gui.EASING_OUTBACK, data.CFG.SCR_TRANSITION_TIME, 0)
  .back_out(transitions.scale_out, gui.EASING_INBACK, data.CFG.SCR_TRANSITION_TIME, 0)
end

return M
