local M = {}
local cfg = require "modules.onet.config"
local utable = require "modules.utils.utable"
local formats = require "modules.utils.formats"
local data = require "modules.data"
local user_data = require "modules.save_data.user_data"
local stats_hub = require "modules.save_data.stats_hub"

local collection = user_data.collection

local PATH = "/custom/levels/"
local FILE_EXT = ".lua"

local function get_path(col, number, stage)
  local name = formats.add_prefix_zeros(col, 2).."_"..
  formats.add_prefix_zeros(number, 2).."_"..
  formats.add_prefix_zeros(stage, 2)
  return name
end

function M.load(col, number, stage, save_to, loaded_data)
  local name = get_path(col, number, stage)
  local level_str = loaded_data or sys.load_resource(PATH..name..FILE_EXT)
  if not level_str then
    return
  end
  local temp_data = loadstring(level_str)()
  save_to.height = temp_data.height
  save_to.width = temp_data.width
  for _, layer in pairs(temp_data.layers) do
    save_to[layer.name] = {}
    local layer_data = save_to[layer.name]
    layer_data.scheme = layer.data
    layer_data.count = {}
    if next(layer.properties) then
      for k, v in pairs(layer.properties) do
        save_to[k] = v
      end
    end
    save_to.specials = {}
    if layer.properties.bomb_1 then
      local bomb_name = "bomb_1"
      local index = 1
      local bombs = {}
      while layer.properties[bomb_name] do
        bombs[#bombs + 1] = {timer = layer.properties[bomb_name]}
        index = index + 1
        bomb_name = "bomb_"..index
      end
      table.sort(bombs,
        function(a, b)
          return a.timer < b.timer
        end
      )
      save_to.specials[cfg.SPECIAL_BOMB_TYPE] = bombs
    end
    for __, type in ipairs(layer.data) do
      if type ~= 0 then
        if not layer_data.count[type] then
          layer_data.count[type] = 0
        end
        layer_data.count[type] = layer_data.count[type] + 1
      end
    end
  end
  return name
end

local function generate(level_data, col)
  local field = level_data.tiles
  local pair_count = level_data.pairs_count
  local specials = level_data.specials or {}
  local specials_types = {}
  local temp_pos, start_interval
  for type, special in pairs(specials) do
    local ttype = {col = cfg.SPECIAL_TYPES, num = type, lvl = 0}
    for k, v in pairs(special) do
      repeat
        start_interval = v.timer - cfg.SPECIAL_STEP[type]
        start_interval = start_interval >= 1 and start_interval or start_interval + 1
        temp_pos = math.random(start_interval, v.timer)
      until not specials_types[temp_pos]
      specials_types[temp_pos] = ttype
    end
  end
  local max = 0
  for type, count in pairs(field.count) do
    if cfg.CAN_GENERATE_HERE[type] or
    level_data.mode == cfg.MODE_HOW_TO_PLAY and type >= cfg.START_INDEX_OF_TILES then
      max = max + count
    end
  end
  local types = {}
  local coll_count_1 = #cfg.TILE_SPRITES[col]
  local important = {}
  for i = 1, coll_count_1 do
    types[#types + 1] = {col = col, num = i, lvl = collection[col][i].lvl}
    important[#important + 1] = #types
  end
  utable.shuffle(types)
  local coll_count_2 = pair_count - coll_count_1
  local not_important = {}
  local other = {}
  --get all tiles from colections > 0
  for i = 1, col - 1 do
    for index, value in ipairs(cfg.TILE_SPRITES[i]) do
      other[#other + 1] = {
        col = i,
        num = index,
        lvl = collection[i][index].lvl
      }
    end
  end
  utable.shuffle(other)
  --get elements from table 0
  local other0 = {}
  for index, value in ipairs(cfg.TILE_SPRITES[0]) do
    other0[#other0 + 1] = {
      col = 0,
      num = index,
      lvl = collection[0][index].lvl
    }
  end
  utable.shuffle(other0)
  for k, v in pairs(other0) do
    other[#other + 1] = v
  end
  -- get just opened tiles at first
  local last = 1
  for k, type in pairs(other) do
    if stats_hub.stats.just_upd[type.col] and stats_hub.stats.just_upd[type.col][type.num] then
      other[k], other[last] = other[last], other[k]
      last = last + 1
    end
  end
  --
  for i = 1, coll_count_2 do
    types[#types + 1] = {col = other[i].col, num = other[i].num, lvl = other[i].lvl}
    not_important[#not_important + 1] = #types
  end
  local types_count = max / 2
  local nums = {}
  repeat
    utable.shuffle(important)
    for i, v in ipairs(important) do
      if #nums < types_count then
        nums[#nums + 1] = v
      end
    end
    utable.shuffle(not_important)
    for i, v in ipairs(not_important) do
      if #nums < types_count then
        nums[#nums + 1] = v
      end
    end
  until #nums >= types_count
  local tiles = {}
  for i, v in ipairs(nums) do
    tiles[#tiles + 1] = types[v]
    tiles[#tiles + 1] = types[v]
  end
  for k, v in pairs(specials_types) do
    table.insert(tiles, k * 2 - 1, v)
    table.insert(tiles, k * 2 - 1, v)
    tiles[#tiles] = nil
    tiles[#tiles] = nil
  end
  return tiles
end

local function tutor_read(level_data, col)
  return generate(level_data, 1)
end

M.generate = {
  [cfg.MODE_HOW_TO_PLAY] = tutor_read,
  [cfg.MODE_LEISURE] = generate,
  [cfg.MODE_TIME] = generate
}

function M.prepair_data(level)
  local array = level.tiles.scheme
  for i, v in ipairs(level.cells.scheme) do
    if v == cfg.CELL_NO then
      array[i] = {col = -1, num = cfg.CELL_NO, lvl = 0}
    end
  end
  local id = 0
  level.tiles.scheme = utable.to_2d_table(array, level.width, level.height)
  local field = level.tiles.scheme
  local temp
  for y, row in ipairs(level.tiles.scheme) do
    for x, type in ipairs(row) do
      id = id + 1
      temp = {type = type, x = x, y = y, id = id, effect = field[y][x]}
      level.tiles.scheme[y][x] = temp
    end
  end
  level.cells.scheme = utable.to_2d_table(level.cells.scheme, level.width, level.height)
end

local function find_next(from, to, levels, new_circle)
  local new_next
  for i = from, to do
    if not new_next and levels[i] and levels[i].circle == 1 then
      new_next = i
    end
  end
  if not new_next then
    new_next, new_circle = find_next(1, from, levels, true)
  end
  return new_next, new_circle
end

function M.get_next_level_num(col, curr_level, amount)
  local next_level = curr_level + 1
  local new_circle = false
  local levels = data.BALANCE.SCORE[col]
  if next_level > #levels or (amount > #levels and levels[next_level].circle == 0) then
    next_level, new_circle = find_next(next_level, #levels, levels, new_circle)
  end
  return next_level, new_circle
end

return M
