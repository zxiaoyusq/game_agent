local M = {}

local pathfinding = require "modules.onet.logic.pathfinding"
local cfg = require "modules.onet.config"
local cell_effects = require "modules.onet.logic.cell_effects"
local utable = require "modules.utils.utable"
local ice = require "modules.onet.logic.ice"

local DEEP_MAX = 3
local deep
local end_search
local curr_max

local function find(tiles_scheme, response, cells_scheme, is_first)
  local from, row
  local unfreez = {}
  local check_from = 1
  if is_first then
    check_from = math.random(1, #tiles_scheme - 2)
  end
  local scheme_size = #tiles_scheme
  local row_size, tile
  for y = check_from, scheme_size do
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
            if (cfg.CAN_TAP_TO[tiles_scheme[iy][ix].effect] and cfg.CAN_TAP_TO[tile.effect] and
            tile.type == tiles_scheme[iy][ix].type) or
            (cfg.EFFECT_TAP[tiles_scheme[iy][ix].effect] and cfg.EFFECT_TAP[tile.effect] and
            tile.effect == tiles_scheme[iy][ix].effect) then
              if pathfinding.find_path(x, y, ix, iy, tiles_scheme) then
                if deep == 1 then
                  response.clicked_tiles[1] = tiles_scheme[y][x]
                  response.clicked_tiles[2] = tiles_scheme[iy][ix]
                end
                if deep < curr_max then
                  deep = deep + 1
                  local copy = utable.copy_3d_table(tiles_scheme)
                  if cfg.CAN_TAP_TO[copy[y][x].effect] then
                    copy[y][x].type = 0
                    copy[iy][ix].type = 0
                  elseif cfg.EFFECT_TAP[copy[y][x].effect] then
                    copy[y][x].effect = cfg.TILE_TYPE_SIMPLE
                    copy[iy][ix].effect = cfg.TILE_TYPE_SIMPLE
                  end
                  ice.find_for_unfreez(copy, response.clicked_tiles[1], response.clicked_tiles[2], unfreez)
                  cell_effects.approve_cell_effects(copy, cells_scheme)
                  if not find(copy, response, cells_scheme) then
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
  if not end_search and is_first then
    find(tiles_scheme, response, cells_scheme)
  end
end

function M.get_hint_pair(tiles_scheme, response, cells_scheme)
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
  count_of_tiles = count_of_tiles / 2
  curr_max = DEEP_MAX <= count_of_tiles and DEEP_MAX or count_of_tiles
  end_search = false
  while not end_search do
    deep = 1
    find(tiles_scheme, response, cells_scheme, true)
    curr_max = curr_max - 1
  end
  collectgarbage()
end

return M
