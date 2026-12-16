local cfg = require "modules.onet.config"

local M = {}

function M.get_current_logic(lvl_mode)
  local curr_mode_module
  if lvl_mode == cfg.MODE_LEISURE then
    curr_mode_module = require "modules.onet.logic.modes.l_leisure"
  elseif lvl_mode == cfg.MODE_TIME then
    curr_mode_module = require "modules.onet.logic.modes.l_time"
  elseif lvl_mode == cfg.MODE_HOW_TO_PLAY then
    curr_mode_module = require "modules.onet.logic.modes.l_howtoplay"
  end
  return curr_mode_module
end

function M.get_current_view(lvl_mode)
  local curr_mode_module
  if lvl_mode == cfg.MODE_LEISURE then
    curr_mode_module = require "modules.onet.view.modes.v_leisure"
  elseif lvl_mode == cfg.MODE_TIME then
    curr_mode_module = require "modules.onet.view.modes.v_time"
  elseif lvl_mode == cfg.MODE_HOW_TO_PLAY then
    curr_mode_module = require "modules.onet.view.modes.v_howtoplay"
  end
  return curr_mode_module
end

return M
