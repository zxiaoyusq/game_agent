local M = {}

local user_data = require "modules.save_data.user_data"
local cfg = require "modules.onet.config"
local omsgs = require "modules.onet.omsgs"
local pathfinding = require "modules.onet.logic.pathfinding"
local passable_state = require "modules.onet.logic.passable_state"
local l_hint = require "modules.onet.logic.l_hint"
local l_rocket = require "modules.onet.logic.l_rocket"
local ice = require "modules.onet.logic.ice"
local cell_effects = require "modules.onet.logic.cell_effects"
local utable = require "modules.utils.utable"
local data = require "modules.data"

local level = user_data.level
local vmath = vmath

local response = {
  success = false,
  path = {
    [1] = {from = vmath.vector3(0, 0, 0), to = vmath.vector3(0, 0, 0)},
    [2] = {from = vmath.vector3(0, 0, 0), to = vmath.vector3(0, 0, 0)},
    [3] = {from = vmath.vector3(0, 0, 0), to = vmath.vector3(0, 0, 0)},
  },
  clicked_tiles = {},
  command = nil,
  level_end = false,
  no_moves = false,
  wrong_path = false,
  end_with_bomb = true,
  speed_factor = 0,
  unfreez = {},
  rockets = {},
  remove_effect = nil
}

local clicked_tile
local prev_time, prev_speed = 0, 0

local logic = {}

local function init()
  for _, value in ipairs(level.data) do
    passable_state.create(response, value)
  end
end

local function add_frame_to_tile(tile)
  clicked_tile = tile
  response.clicked_tiles[1] = clicked_tile
  response.command = omsgs.ADD_FRAME_TO_TILE
  response.success = true
end

local function specials_move()
  for k, special in pairs(level.curr_data.specials) do
    if k == cfg.SPECIAL_BOMB_TYPE then
      for key, v in pairs(special) do
        v.timer = v.timer - 1
        if v.timer == 0 then
          response.end_with_bomb = true
        end
      end
    end
  end
end

local function check_is_special_removed(tile1, tile2)
  local index1, index2
  index1 = tile1.index or tile1.id
  index2 = tile2.index or tile2.id
  for k, special in pairs(level.curr_data.specials) do
    if k == cfg.SPECIAL_BOMB_TYPE then
      for n = #special, 1, - 1 do
        local v = special[n]
        for i = #v.id, 1, - 1 do
          if v.id[i] == index1 or v.id[i] == index2 then
            table.remove(v.id, i)
          end
        end
        if #v.id == 0 then
          table.remove(special, n)
        end
      end
    end
    if #special == 0 then
      level.curr_data.specials[k] = nil
    end
  end
end

local function mult_calculate()
  local time = socket.gettime()
  local diff = time - prev_time
  local d_count = math.floor(diff / data.BALANCE.CONST.time_mult)
  local mult_num = prev_speed - d_count
  mult_num = mult_num < 1 and 1 or mult_num
  if diff < data.BALANCE.CONST.time_mult then
    mult_num = prev_speed + 1
    local max = #data.BALANCE.CONST.time_mult_step
    if mult_num > max then
      mult_num = max
    end
  end
  response.speed_factor = mult_num
  prev_time = time
  prev_speed = response.speed_factor
end

local function remove_tile_frame()
  clicked_tile = nil
  response.command = omsgs.REMOVE_TILE_FRAME
  response.success = true
end

local function click_to_tile(message)
  local tile = message.clicked_tile
  if cfg.EFFECT_NO_ACTION[tile.effect] then
    response.success = false
    response.command = omsgs.NO_ACTION
  elseif not clicked_tile then
    add_frame_to_tile(tile)
  else
    if clicked_tile == tile then
      remove_tile_frame()
    elseif cfg.EFFECT_TAP[tile.effect] and cfg.EFFECT_TAP[clicked_tile.effect] and
      tile.effect == clicked_tile.effect then
        if pathfinding.find_path(clicked_tile.x, clicked_tile.y, tile.x, tile.y,
        level.curr_data.tiles.scheme, response.path) then
          response.clicked_tiles[1] = clicked_tile
          response.clicked_tiles[2] = tile
          check_is_special_removed(clicked_tile, tile)
          ice.find_for_unfreez(level.curr_data.tiles.scheme, tile, clicked_tile, response.unfreez)
          response.command = omsgs.DRAW_LINE
          local tile1 = level.curr_data.tiles.scheme[tile.y][tile.x]
          response.remove_effect = tile1.effect
          tile1.effect = cfg.TILE_TYPE_SIMPLE
          local tile2 = level.curr_data.tiles.scheme[clicked_tile.y][clicked_tile.x]
          tile2.effect = cfg.TILE_TYPE_SIMPLE
          clicked_tile = nil
          response.success = true
        else
          response.wrong_path = true
          response.clicked_tiles[2] = clicked_tile
          add_frame_to_tile(tile)
        end
      elseif cfg.CAN_TAP_TO[tile.effect] and cfg.CAN_TAP_TO[clicked_tile.effect] and
        clicked_tile.type == tile.type then
          if pathfinding.find_path(clicked_tile.x, clicked_tile.y, tile.x, tile.y,
          level.curr_data.tiles.scheme, response.path) then
            response.clicked_tiles[1] = clicked_tile
            response.clicked_tiles[2] = tile
            check_is_special_removed(clicked_tile, tile)
            ice.find_for_unfreez(level.curr_data.tiles.scheme, tile, clicked_tile, response.unfreez)
            response.command = omsgs.DRAW_LINE
            local tile1 = level.curr_data.tiles.scheme[tile.y][tile.x]
            tile1.type = cfg.CELL_NO
            tile1.effect = cfg.CELL_NO
            local tile2 = level.curr_data.tiles.scheme[clicked_tile.y][clicked_tile.x]
            tile2.type = cfg.CELL_NO
            tile2.effect = cfg.CELL_NO
            clicked_tile = nil
            response.success = true
            mult_calculate()
          else
            response.wrong_path = true
            response.clicked_tiles[2] = clicked_tile
            add_frame_to_tile(tile)
          end
        else
          add_frame_to_tile(tile)
        end
      end
    end

    local function check_is_end_level()
      local row, tile, row_size
      local scheme = level.curr_data.tiles.scheme
      local scheme_size = #scheme
      for y = 1, scheme_size do
        row = scheme[y]
        row_size = #row
        for x = 1, row_size do
          tile = row[x]
          if tile.type ~= cfg.CELL_NO and tile.type.col ~= cfg.CELL_TYPES then
            return
          end
        end
      end
      response.level_end = true
    end

    local function check_is_no_moves()
      local scheme = level.curr_data.tiles.scheme
      local from, row, tile, row_size
      local scheme_size = #scheme
      local tile2
      for y = 1, scheme_size do
        row = scheme[y]
        row_size = #row
        for x = 1, row_size do
          tile = row[x]
          if tile.type ~= cfg.CELL_NO and tile.type.col ~= cfg.CELL_TYPES and (cfg.CAN_TAP_TO[tile.effect] or
          cfg.EFFECT_TAP[tile.effect]) then
            from = x + 1
            for iy = y, #scheme do
              for ix = from, #row do
                tile2 = scheme[iy][ix]
                if (cfg.CAN_TAP_TO[tile2.effect] and cfg.CAN_TAP_TO[tile.effect] and tile.type == tile2.type) or
                (cfg.EFFECT_TAP[tile2.effect] and cfg.EFFECT_TAP[tile.effect] and tile.effect == tile2.effect) then
                  if pathfinding.find_path(x, y, ix, iy, scheme) then
                    return
                  end
                end
              end
              from = 1
            end
          end
        end
      end
      response.no_moves = true
    end

    local function shuffle()
      passable_state.create(response, level.curr_data, true)
      level.curr_data.tiles.copy = nil
      response.success = true
      response.command = omsgs.SHUFFLE
      collectgarbage()
    end

    function M.restart()
      clicked_tile = nil
      prev_time = 0
      prev_speed = 0
    end

    logic[omsgs.INIT] = init
    logic[omsgs.SHUFFLE] = shuffle
    logic[omsgs.CLICK_TO_TILE] = click_to_tile
    logic[omsgs.NO_MOVE_CHECK] = check_is_no_moves

    logic[omsgs.INITED] = function(message)
      check_is_no_moves()
      clicked_tile = nil
    end

    logic[omsgs.END_MOVE] = function(message)
      response.success = cell_effects.approve_cell_effects(level.curr_data.tiles.scheme, level.curr_data.cells.scheme)
      check_is_no_moves()
      check_is_end_level()
      specials_move()
      response.command = omsgs.END_MOVE
    end

    logic[omsgs.HINT] = function(message)
      check_is_no_moves()
      if not response.no_moves then
        l_hint.get_hint_pair(level.curr_data.tiles.scheme, response, level.curr_data.cells.scheme)
      end
      response.command = omsgs.HINT
    end

    logic[omsgs.ROCKET] = function(message)
      check_is_no_moves()
      if not response.no_moves then
        remove_tile_frame()
        l_rocket.find_pairs(level.curr_data.tiles.scheme, response, level.curr_data.cells.scheme, level.curr_data.specials)
        local from = 1
        local max = #response.rockets - 1
        for i = 0, max, 2 do
          check_is_special_removed(response.rockets[i + 1], response.rockets[i + 2])
          from = ice.find_for_unfreez(level.curr_data.tiles.scheme, response.rockets[i + 1], response.rockets[i + 2], response.unfreez, from)
        end
      end
      response.command = omsgs.ROCKET
    end

    logic[omsgs.END_ROCKET] = function(message)
      mult_calculate()
      response.command = omsgs.END_ROCKET
    end

    function M.handleGameMove(message_id, message)
      response.success = false
      response.command = nil
      response.level_end = false
      response.no_moves = false
      response.wrong_path = false
      response.end_with_bomb = false
      response.speed_factor = 0
      response.remove_effect = nil
      logic[message_id](message)
      return response
    end

    return M
