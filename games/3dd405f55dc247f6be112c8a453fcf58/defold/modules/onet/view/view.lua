local M = {}

local user_data = require "modules.save_data.user_data"
local helper = require "modules.render.helper"
local omsgs = require "modules.onet.omsgs"
local animate = require "modules.animate"
local v_hint = require "modules.onet.view.v_hint"
local msgs = require "modules.msgs"
local snd = require "modules.sounds.snd"
local cfg = require "modules.onet.config"

local data = require "modules.data"
local extra_math = require "modules.utils.extra_math"

local field_anim = require "modules.onet.view.field_anim"
local frames = require "modules.onet.view.frames"
local lines = require "modules.onet.view.lines"
local sizes = require "modules.onet.view.sizes"
local tiles = require "modules.onet.view.tiles"
local blocks = require "modules.onet.view.blocks"
local cell_icons = require "modules.onet.view.cell_icons"

local level = user_data.level

local vmath = vmath

M.is_can_click = true

local check_logic

local function change_field_state(self)
  M.is_can_click = false
  local is_convey = nil
  local start_count, finish_count = 0, 0
  local counter = function()
    finish_count = finish_count + 1
    if finish_count == start_count then
      M.is_can_click = true
    end
  end
  local scheme = level.curr_data.tiles.scheme
  for y, row in pairs(scheme) do
    for x, data_tile in pairs(row) do
      local tile = self.tiles[data_tile.id]
      if tile.enable and tile.id and (tile.x ~= data_tile.x or tile.y ~= data_tile.y) then
        start_count = start_count + 1
        sizes.get_position(data_tile.x, data_tile.y, sizes.Z_LAYERS[4], tile.pos)
        if extra_math.lenght(tile.x, tile.y, data_tile.x, data_tile.y) > 2 and tile.enable == true then
          tiles.convey_move(self, tile, data_tile, counter)
          is_convey = true
        else
          is_convey = not is_convey and false or is_convey
          tiles.wind_fly_tile(self, tile, data_tile, counter)
        end
      end
    end
  end
  if is_convey == true then
    snd.play_snd(snd.data.SND.game_m_convey)
  elseif is_convey == false then
    snd.play_snd(snd.data.SND.game_m_wind)
  end
  if start_count == 0 then
    M.is_can_click = true
  end
end

function M.end_move_callback(self)
  local response = check_logic(self, omsgs.END_MOVE, self.smessage)
  tiles.specials_update(self, level.curr_data.specials, true)
  if response.success then
    if not response.no_moves then
      M.is_can_click = true
    end
  else
    change_field_state(self)
  end
end

local function show_lines_and_frames(self, response, cb)
  local path, tiles_table = response.path, response.clicked_tiles
  M.is_can_click = false
  local count = 0
  local counter = function()
    count = count + 1
    if count == 4 then
      M.end_move_callback(self)
    end
  end
  frames.show(self, 2, tiles_table[2].pos, true,
    function()
      cb(counter)
      tiles.neighbors_reaction(self, tiles_table[1], response.speed_factor)
      tiles.neighbors_reaction(self, tiles_table[2], response.speed_factor)
    end
  )
  lines.draw(self, path)
end

function M.before_shuffle_anim(self, cb)
  M.is_can_click = false
  timer.delay(1, false,
    function()
      M.is_can_click = false
      tiles.shake_tiles(self,
        function()
          M.is_can_click = true
          cb(self)
        end
      )
    end
  )
end

function M.shuffle(self)
  M.is_can_click = false
  check_logic(self, omsgs.SHUFFLE, self.smessage)
  field_anim.hide(self, 0.2, self.for_show_hide, self.active_frame,
    function()
      tiles.init(self, level.curr_data.tiles.scheme)
      tiles.specials_update(self, level.curr_data.specials)
      M.is_can_click = true
      field_anim.show_random_anim(self, 0.4, self.for_show_hide, self.active_frame,
        function()
          msg.post(msgs.PATH_GAME_UI, msgs.C_SHOWED, {after_shuffle = true})
        end
      )
    end,
    true
  )
end

local function click_to_tile_result(self, response)
  if response.success then
    if response.command == omsgs.ADD_FRAME_TO_TILE then
      animate.obj_touch(self, response.clicked_tiles[1].id)
      frames.show(self, 1, response.clicked_tiles[1].pos, true)
      animate.obj_touch(self, self.active_frame[1].id)
      tiles.up_neighbor_reaction(self, response.clicked_tiles[1])
      if not response.wrong_path then
        snd.play_snd(snd.data.SND.game_plate_select)
      else
        snd.play_snd(snd.data.SND.game_plate_change)
        animate.obj_shake(self, response.clicked_tiles[1].id, nil, - 15)
        animate.obj_shake(self, response.clicked_tiles[2].id, nil, - 15)
      end
    elseif response.command == omsgs.REMOVE_TILE_FRAME then
      frames.hide(self, 1, true)
      snd.play_snd(snd.data.SND.game_plate_select)
    elseif response.command == omsgs.DRAW_LINE then
      v_hint.cancel_hint_anim(self)
      animate.obj_touch(self, response.clicked_tiles[1].id)
      animate.obj_touch(self, self.active_frame[1].id)
      animate.obj_touch(self, response.clicked_tiles[2].id)
      frames.show(self, 2, response.clicked_tiles[2].pos, true)
      animate.obj_touch(self, self.active_frame[2].id)
      tiles.unfreez(self, response.unfreez)
      snd.play_snd(snd.data.SND.game_plate_select)
      if not response.remove_effect then
        snd.play_snd(snd.data.SND.game_plate_match)
        show_lines_and_frames(self, response,
          function(cb)
            frames.hide_animation(self, response.clicked_tiles, cb)
            tiles.hide_animation(self, response.clicked_tiles, cb)
            tiles.match_animation(self, response.clicked_tiles, response.speed_factor)
          end
        )
      else
        if response.remove_effect == cfg.TILE_TYPE_UNKNOWN then
          snd.play_snd(snd.data.SND.game_wood)
        end
        show_lines_and_frames(self, response,
          function(cb)
            frames.hide_animation(self, response.clicked_tiles, cb)
            tiles.remove_effect[response.remove_effect](self, response.clicked_tiles, cb)
          end
        )
      end
    end
  else
    animate.obj_shake(self, self.smessage.clicked_tile.id, nil, - 15)
  end
end

function M.on_click(self, action)
  if M.is_can_click and action.pressed then
    local pos = helper.action_to_mode(action, helper.fit)
    local _tile, size = nil, 10000
    local len
    for _, tile in pairs(self.tiles) do
      if tile.enable and sizes.AABB(tile.pos, pos) then
        len = vmath.length(tile.pos - pos)
        if size > len then
          _tile = tile
          size = len
        end
      end
    end
    if _tile then
      self.smessage.clicked_tile = _tile
      local response = check_logic(self, omsgs.CLICK_TO_TILE, self.smessage)
      click_to_tile_result(self, response)
      return true
    end
  end
end

function M.init(self, callback)
  check_logic = callback
  self.smessage = {
    clicked_tile = nil
  }
  frames.create(self)
  lines.create(self)
  tiles.create(self)
  blocks.create(self)
  cell_icons.create(self)
  self.for_show_hide = {self.tiles, self.blocks}

  msg.post(msgs.PATH_GAME_DARK, msgs.DISABLE)
  animate.sprite_hide(self, msgs.PATH_GAME_DARK)

  tiles.specials_update(self, level.curr_data.specials)
  M.is_can_click = false
end

function M.hide(self, delay, callback)
  M.is_can_click = false
  field_anim.hide(self, delay, self.for_show_hide, self.active_frame, callback)
end

function M.show(self)
  field_anim.show(self, data.CFG.SCR_TRANSITION_TIME, self.for_show_hide, self.active_frame,
  function()
    -- reset_just_updated line instead
      -- tiles.show_just_updated(self,
        -- function()
          M.is_can_click = true
        -- end)
    end)
  snd.play_snd(snd.data.SND.game_plates_appear)
end

function M.update_orient(self, orientation, is_need_to_hide_tiles)
  tiles.reset_just_updated(self)
  blocks.remove_blocks(self)
  sizes.set_orientation(orientation)
  tiles.init(self, level.curr_data.tiles.scheme, is_need_to_hide_tiles)
  blocks.init(self, level.curr_data.cells.scheme, is_need_to_hide_tiles)
  cell_icons.init(self, level.curr_data.cells.scheme, is_need_to_hide_tiles)
  tiles.specials_update(self, level.curr_data.specials)
  if self.smessage.clicked_tile then
    frames.show(self, 1, self.smessage.clicked_tile.pos, false)
  end
end

return M
