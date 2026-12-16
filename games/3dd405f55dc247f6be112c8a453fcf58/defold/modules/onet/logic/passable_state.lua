local M = {}

local cfg = require "modules.onet.config"
local pathfinding = require "modules.onet.logic.pathfinding"
local cell_effects = require "modules.onet.logic.cell_effects"
local ice = require "modules.onet.logic.ice"
local extra_math = require "modules.utils.extra_math"
local utable = require "modules.utils.utable"

local math = math

local MIN_LEN = 5
local MAX_TRIES = 1000

local function change_effect_place(effects, copy)
  local num = math.random(1, #effects)
  local _y_count, _x_count = #copy, #copy[1]
  local x, y, _tile
  repeat
    x = math.random(1, _x_count)
    y = math.random(1, _y_count)
    _tile = copy[y][x]
  until cfg.CAN_TAP_TO[_tile.effect] and _tile ~= effects[num] and _tile.effect ~= effects[num].effect and
  not _tile.prev_effect

  copy[y][x].effect, effects[num].effect = effects[num].effect, copy[y][x].effect
  effects[num] = copy[y][x]
end

local function create_passable_state(response, level)
  local copy = level.tiles.copy
  local scheme = level.tiles.scheme
  local tileset = level.tileset
  local cells_scheme = level.cells.scheme
  local counter = 0
  local spec_counter, spec_counter2 = 1, 1
  local max_tries = MAX_TRIES
  local last_max = max_tries * 4
  local x1, x2, y1, y2
  local l1, l2, l3 = #copy[1], #copy, #tileset
  local min, type_num
  local p_tries = 0
  local tile1, tile2, scheme_tile_1, scheme_tile_2
  local unfreez = {}
  local effect_moved = false

  local unk_tiles = {}
  local _y_count, _x_count = #copy, #copy[1]
  local _tile, _tile1, total, isDone
  for _y = 1, _y_count do
    for _x = 1, _x_count do
      _tile = copy[_y][_x]
      if _tile.effect == cfg.TILE_TYPE_UNKNOWN then
        unk_tiles[#unk_tiles + 1] = _tile
      end
    end
  end

  local unk_count = #unk_tiles

  local MIN = level.min_distance or MIN_LEN

  local get = function(px, py, mn)
    local x, y
    local tries = 0
    min = mn or MIN
    repeat
      tries = tries + 1
      if tries > max_tries and min > 0 then
        math.randomseed(os.time() * math.random())
        min = min - 1
        tries = tries - max_tries
      elseif min == 0 and tries > last_max then
        print("HAVE NO COMBINATIONS in PASSABLE STATE MODULE")
        return
      end
      x = math.random(1, l1)
      y = math.random(1, l2)
    until not (
      not cfg.CAN_TAP_TO[copy[y][x].effect] or
      (px == x and py == y) or
      (px and extra_math.lenght(x, y, px, py) < min) or
      (level.specials[tileset[counter + 1].num] and copy[y][x].unk)
    )
    return x, y
  end

  repeat
    min = MIN
    if unk_count > 0 then
      repeat
        isDone = false
        total = unk_count - 1
        for step = 1, total do
          _tile1 = unk_tiles[step]
          if not isDone then
            for i = step + 1, unk_count do
              _tile = unk_tiles[i]
              if not isDone and pathfinding.find_path(_tile1.x, _tile1.y, _tile.x, _tile.y, copy, response.path) then
                isDone = true
                unk_count = unk_count - 2
                _tile1.prev_effect = _tile1.effect
                _tile1.effect = cfg.TILE_TYPE_SIMPLE
                _tile.prev_effect = _tile.effect
                _tile.effect = cfg.TILE_TYPE_SIMPLE
                table.remove(unk_tiles, i)
                table.remove(unk_tiles, step)
                ice.find_for_unfreez(copy, _tile1, _tile, unfreez)
                cell_effects.approve_cell_effects(copy, cells_scheme)
              end
            end
          end
        end
      until not isDone or unk_count == 0
    end

    repeat
      if p_tries > max_tries then
        if min > 0 then
          min = min - 1
          p_tries = p_tries - max_tries
        else
          if #unk_tiles > 0 then
            change_effect_place(unk_tiles, copy)
            effect_moved = true
            p_tries = 0
            min = MIN
          else
            return
          end
        end
      end
      x1, y1 = get(nil, nil, min)
      x2, y2 = get(x1, y1, min)
      p_tries = p_tries + 1
    until pathfinding.find_path(x1, y1, x2, y2, copy, response.path)

    p_tries = 0
    tile1 = copy[y1][x1]
    tile2 = copy[y2][x2]
    scheme_tile_1 = scheme[tile1.start_y][tile1.start_x]
    scheme_tile_2 = scheme[tile2.start_y][tile2.start_x]

    if effect_moved then
      scheme_tile_1.effect = tile1.prev_effect or tile1.effect
      scheme_tile_2.effect = tile2.prev_effect or tile2.effect
    end

    counter = counter + 1
    scheme_tile_1.type = tileset[counter]
    tile1.unk = nil
    counter = counter + 1
    scheme_tile_2.type = tileset[counter]
    tile2.unk = nil

    if level.specials[scheme_tile_1.type.num] then
      type_num = scheme_tile_1.type.num
      if not level.specials[type_num][spec_counter].id then
        level.specials[type_num][spec_counter].id = {0, 0}
      end
      level.specials[type_num][spec_counter].id[spec_counter2] = scheme_tile_1.id
      spec_counter2 = spec_counter2 + 1
      if not level.specials[type_num][spec_counter].id[spec_counter2] then
        spec_counter2 = 1
        spec_counter = spec_counter + 1
      end
      level.specials[type_num][spec_counter].id[spec_counter2] = scheme_tile_2.id
      spec_counter2 = spec_counter2 + 1
      if not level.specials[type_num][spec_counter].id[spec_counter2] then
        spec_counter2 = 1
        spec_counter = spec_counter + 1
      end
    end

    tile1.type = cfg.CELL_NO
    tile2.type = cfg.CELL_NO
    tile1.effect = cfg.CELL_NO
    tile2.effect = cfg.CELL_NO
    ice.find_for_unfreez(copy, tile1, tile2, unfreez)
    cell_effects.approve_cell_effects(copy, cells_scheme)
  until counter == l3
end

local function hand_made_level(response, level)
  local copy = level.tiles.copy
  local scheme = level.tiles.scheme
  local tileset = level.tileset
  local temp = {}
  local counter = 1
  for k, _ in pairs(level.tiles.count) do
    temp[k] = tileset[counter]
    counter = counter + 2
  end
  for y, row in ipairs(copy) do
    for x, tile in ipairs(row) do
      if type(tile.type) == "number" and tile.type >= cfg.START_INDEX_OF_TILES then
        scheme[y][x].type = temp[tile.type]
        scheme[y][x].effect = cfg.TILE_TYPE_SIMPLE
      end
    end
  end
end

local function create_copy(level)
  local scheme = level.tiles.scheme
  local copy = utable.copy_3d_table(scheme)
  level.tiles.copy = copy
  local scheme_size = #copy
  local row_size, row, tile
  for y = 1, scheme_size do
    row = copy[y]
    row_size = #row
    for x = 1, row_size do
      tile = copy[y][x]
      tile.start_x = x
      tile.start_y = y
    end
  end
end

local function generate_tileset(level)
  local tile_types = {}
  local scheme = level.tiles.scheme
  local row, item, row_size
  local scheme_size = #scheme
  for y = 1, scheme_size do
    row = scheme[y]
    row_size = #row
    for x = 1, row_size do
      item = row[x]
      if item.type ~= cfg.CELL_NO and item.type.col ~= cfg.CELL_TYPES then
        tile_types[#tile_types + 1] = item.type
      end
    end
  end

  table.sort(tile_types,
    function(a, b)
      if a.col == b.col then
        if a.num == b.num then
          return a.lvl < b.lvl
        end
        return a.num < b.num
      end
      return a.col < b.col
    end
  )

  level.tileset = tile_types
end

function M.create(response, level, is_need_to_generate_tileset)
  if is_need_to_generate_tileset then
    generate_tileset(level)
  end
  create_copy(level)
  if level.mode == cfg.MODE_HOW_TO_PLAY then
    hand_made_level(response, level)
  else
    create_passable_state(response, level)
  end
end

return M
