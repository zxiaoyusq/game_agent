local M = {}
local cfg = require "modules.onet.config"

local function is_need_unfreez(tile)
  if tile and tile.effect == cfg.TILE_TYPE_ICE then
    return true
  end
end

local function unfreen_one_neighbor(field, tile, save_to, save_from)
  local x, y = tile.x, tile.y
  tile = field[y - 1] and field[y - 1][x]
  if is_need_unfreez(tile) then
    tile.effect = cfg.TILE_TYPE_SIMPLE
    save_to[save_from] = tile
    save_from = save_from + 1
  end
  tile = field[y + 1] and field[y + 1][x]
  if is_need_unfreez(tile) then
    tile.effect = cfg.TILE_TYPE_SIMPLE
    save_to[save_from] = tile
    save_from = save_from + 1
  end
  tile = field[y][x - 1]
  if is_need_unfreez(tile) then
    tile.effect = cfg.TILE_TYPE_SIMPLE
    save_to[save_from] = tile
    save_from = save_from + 1
  end
  tile = field[y][x + 1]
  if is_need_unfreez(tile) then
    tile.effect = cfg.TILE_TYPE_SIMPLE
    save_to[save_from] = tile
    save_from = save_from + 1
  end
  return save_from
end

function M.find_for_unfreez(field, tile1, tile2, save_to, save_from)
  save_from = save_from or 1
  save_from = unfreen_one_neighbor(field, tile1, save_to, save_from)
  save_from = unfreen_one_neighbor(field, tile2, save_to, save_from)
  for i = save_from, #save_to do
    save_to[i] = nil
  end
  return save_from
end

return M
