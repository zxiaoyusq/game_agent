local M = {}

local pathfinding = require "modules.onet.logic.pathfinding"
local cfg = require "modules.onet.config"
local cell_effects = require "modules.onet.logic.cell_effects"
local utable = require "modules.utils.utable"
local data = require "modules.data"
local ice = require "modules.onet.logic.ice"

local DEEP_MAX = 3
local TRIES_MAX = 10000
local deep
local end_search
local curr_max
local explode_count

local function add_pair(count, tiles_scheme, array)
  local row, tile2
  local scheme_size = #tiles_scheme
  local row_size, tile
  local check_from = math.random(1, #tiles_scheme)
  for y = check_from, scheme_size do
    row = tiles_scheme[y]
    row_size = #row
    for x = 1, row_size do
      tile = row[x]
      if tile.type ~= cfg.CELL_NO and tile.type.col ~= cfg.CELL_TYPES and not utable.find_key_by_value(array, tile) then
        for iy = 1, #tiles_scheme do
          for ix = 1, #row do
            tile2 = tiles_scheme[iy][ix]
            if tile ~= tile2 and not utable.find_key_by_value(array, tile2) and
            ((cfg.CAN_TAP_TO[tile.effect] and cfg.CAN_TAP_TO[tile2.effect] and tile.type == tile2.type) or
            (cfg.EFFECT_TAP[tile.effect] and cfg.EFFECT_TAP[tile2.effect] and tile.effect == tile2.effect)) then
              array[count + 1] = tile
              array[count + 2] = tile2
              count = count + 2
              return count
            end
          end
        end
      end
    end
  end
  return count
end

local function fill(tiles_scheme, array, specials)
  local count = 0
  local max = explode_count * 2
  for k, special in pairs(specials) do
    if k == cfg.SPECIAL_BOMB_TYPE then
      for key, v in pairs(special) do
        for i = #v.id, 1, - 1 do
          count = count + 1
          array[count] = utable.find2d_element_by_value_in_field(tiles_scheme, "id", v.id[i])
        end
      end
    end
  end
  local tries = TRIES_MAX
  while count ~= max do
    tries = tries - 1
    count = add_pair(count, tiles_scheme, array)
    if tries == 0 then
      return
    end
  end
end

local function check_next_move_deeper(tiles_scheme, cells_scheme)
  local from, row
  local scheme_size = #tiles_scheme
  local row_size, tile, tile2
  local unfreez = {}
  for y = 1, scheme_size do
    row = tiles_scheme[y]
    row_size = #row
    for x = 1, row_size do
      tile = row[x]
      if tile.type ~= cfg.CELL_NO and tile.type.col ~= cfg.CELL_TYPES and
      (cfg.CAN_TAP_TO[tile.effect] or cfg.EFFECT_TAP[tile.effect]) then
        from = x + 1
        for iy = y, #tiles_scheme do
          for ix = from, #row do
            if end_search then
              return true
            end
            tile2 = tiles_scheme[iy][ix]
            if (cfg.CAN_TAP_TO[tile2.effect] and cfg.CAN_TAP_TO[tile.effect] and
            tile.type == tile2.type) or
            (cfg.EFFECT_TAP[tile2.effect] and cfg.EFFECT_TAP[tile.effect]
            and tile.effect == tile2.effect) then
              if pathfinding.find_path(x, y, ix, iy, tiles_scheme) then
                if deep <= curr_max then
                  deep = deep + 1
                  local new_copy = utable.copy_3d_table(tiles_scheme)
                  if cfg.CAN_TAP_TO[tile.effect] then
                    new_copy[y][x].type = 0
                    new_copy[iy][ix].type = 0
                  elseif cfg.EFFECT_TAP[tile.effect] then
                    new_copy[y][x].effect = cfg.TILE_TYPE_SIMPLE
                    new_copy[iy][ix].effect = cfg.TILE_TYPE_SIMPLE
                  end
                  ice.find_for_unfreez(new_copy, new_copy[y][x], new_copy[iy][ix], unfreez)
                  cell_effects.approve_cell_effects(new_copy, cells_scheme)
                  if not check_next_move_deeper(new_copy, cells_scheme) then
                    deep = deep - 1
                  end
                else
                  end_search = true
                end
              end
            end
          end
          from = 1
        end
      end
    end
  end
end

local function find(tiles_scheme, rockets, cells_scheme, is_first, specials)
  deep = 0
  fill(tiles_scheme, rockets, specials)
  local copy = utable.copy_3d_table(tiles_scheme)
  for k, v in pairs(rockets) do
    if cfg.CAN_TAP_TO[v.effect] then
      copy[v.y][v.x].type = 0
    elseif cfg.EFFECT_TAP[v.effect] then
      copy[v.y][v.x].effect = cfg.TILE_TYPE_SIMPLE
    end
  end
  local count = #rockets
  local unfreez = {}
  for i = 1, count, 2 do
    ice.find_for_unfreez(copy, rockets[i], rockets[i + 1], unfreez)
  end
  cell_effects.approve_cell_effects(copy, cells_scheme)
  check_next_move_deeper(copy, cells_scheme)
end

function M.find_pairs(tiles_scheme, response, cells_scheme, specials)
  local rockets = response.rockets
  local count_of_tiles = 0
  local scheme_size = #tiles_scheme
  local row, tile, row_size
  for y = 1, scheme_size do
    row = tiles_scheme[y]
    row_size = #row
    for x = 1, row_size do
      tile = row[x]
      if tile.type ~= cfg.CELL_NO and tile.type.col ~= cfg.CELL_TYPES then
        count_of_tiles = count_of_tiles + 1
      end
    end
  end
  local half = count_of_tiles / 2
  explode_count = data.BALANCE.CONST.rocket_tiles_count < half and data.BALANCE.CONST.rocket_tiles_count or half
  count_of_tiles = half - explode_count
  curr_max = DEEP_MAX <= count_of_tiles and DEEP_MAX or count_of_tiles
  end_search = false
  if count_of_tiles == 0 then
    end_search = true
  end
  local checker = 0
  repeat
    checker = checker + 1
    local count = #rockets
    for i = count, 1, - 1 do
      rockets[i] = nil
    end
    find(tiles_scheme, rockets, cells_scheme, true, specials)
    if checker % 3 == 0 then
      curr_max = curr_max - 1
    end
  until end_search
  -- while not end_search do
  --   
  -- end

  for k, v in pairs(rockets) do
    if cfg.EFFECT_TAP[tiles_scheme[v.y][v.x].effect] then
      tiles_scheme[v.y][v.x].effect = cfg.TILE_TYPE_SIMPLE
    else
      tiles_scheme[v.y][v.x].type = cfg.CELL_NO
      tiles_scheme[v.y][v.x].effect = cfg.CELL_NO
    end
  end
  collectgarbage()
end

return M
