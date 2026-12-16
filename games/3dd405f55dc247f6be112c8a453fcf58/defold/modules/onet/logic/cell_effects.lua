local cfg = require "modules.onet.config"

local M = {}

local vmath = vmath

local WIND = {
  [cfg.CELL_TYPE_WIND_L] = vmath.vector3(-1, 0, 0),
  [cfg.CELL_TYPE_WIND_R] = vmath.vector3(1, 0, 0),
  [cfg.CELL_TYPE_WIND_U] = vmath.vector3(0, - 1, 0),
  [cfg.CELL_TYPE_WIND_D] = vmath.vector3(0, 1, 0),
}

local CONVEY = {
  [cfg.CELL_TYPE_CONVEY_L] = vmath.vector3(-1, 0, 0),
  [cfg.CELL_TYPE_CONVEY_R] = vmath.vector3(1, 0, 0),
  [cfg.CELL_TYPE_CONVEY_U] = vmath.vector3(0, - 1, 0),
  [cfg.CELL_TYPE_CONVEY_D] = vmath.vector3(0, 1, 0),
}

function M.wind(tiles, cells)
  local dir, next_tile
  local isMove = true
  local no_wind = true
  local tile, row, type, row_size
  local cells_size = #cells
  while isMove do
    isMove = false
    for y = 1, cells_size do
      row = cells[y]
      row_size = #row
      for x = 1, row_size do
        type = row[x]
        dir = WIND[type]
        tile = tiles[y][x]
        if dir and tile.type ~= cfg.CELL_NO then
          next_tile = tiles[y + dir.y] and tiles[y + dir.y][x + dir.x]
          if next_tile and next_tile.type == cfg.CELL_NO then
            tile.x = x + dir.x
            tile.y = y + dir.y
            tiles[y + dir.y][x + dir.x].x = x
            tiles[y + dir.y][x + dir.x].y = y
            tiles[y][x], tiles[y + dir.y][x + dir.x] = tiles[y + dir.y][x + dir.x], tiles[y][x]
            isMove = true
            no_wind = false
          end
        end
      end
    end
  end
  return no_wind
end

function M.convey(tiles, cells)
  local dir, next_tile, mx, my, next_cell, next_x, next_y, next_dir
  local isMove = true
  local no_convey = true
  local temp_line = {}
  local row, type, row_size, tile, tile1
  local cells_size = #cells
  while isMove do
    isMove = false
    for y = 1, cells_size do
      row = cells[y]
      row_size = #row
      for x = 1, row_size do
        type = row[x]
        dir = CONVEY[type]
        if dir and not tiles[y][x].done then
          next_x = x + dir.x
          next_y = y + dir.y
          next_tile = tiles[next_y] and tiles[next_y][next_x]
          next_cell = cells[next_y] and cells[next_y][next_x]
          next_dir = CONVEY[next_cell]
          if next_tile and next_tile.type == cfg.CELL_NO and (not next_dir or next_dir == dir) and
          next_cell ~= cfg.CELL_TYPE_EMPTY then
            tile = tiles[y][x]
            tile.done = true
            tile.x = next_x
            tile.y = next_y
            tiles[next_y][next_x].x = x
            tiles[next_y][next_x].y = y
            tiles[y][x], tiles[next_y][next_x] = tiles[next_y][next_x], tiles[y][x]
            no_convey = false
            isMove = true
          elseif not next_tile or next_cell == cfg.CELL_TYPE_EMPTY or
            next_cell == cfg.CELL_NO or (next_dir and next_dir ~= dir) then
            mx = next_x - dir.x * #tiles[1]
            my = next_y - dir.y * #tiles
            local first = nil
            if dir.x ~= 0 then
              for i = mx, next_x, dir.x do
                if not first and cells[my] and cells[my][i] == type then
                  first = i
                end
              end
            end
            mx = first or mx
            first = nil
            if dir.y ~= 0 then
              for i = my, next_y, dir.y do
                if not first and cells[i] and cells[i][mx] == type then
                  first = i
                end
              end
            end
            my = first or my
            if not temp_line[my] then
              temp_line[my] = {}
            end
            if not temp_line[my][mx] then
              temp_line[my][mx] = {}
            end
            tile = temp_line[my][mx]
            tile1 = tiles[y][x]
            tile.type = tile1.type
            tile.x = mx
            tile.y = my
            tile.start_x = tile1.start_x
            tile.start_y = tile1.start_y
            tile.id = tile1.id
            tile.effect = tile1.effect
            tile.repl = tile1
            tile1.type = cfg.CELL_NO
            tile1.effect = cfg.CELL_NO
            tile1.done = true
            no_convey = false
            isMove = true
          end
        end
      end
    end
  end
  for y = 1, cells_size do
    row = cells[y]
    row_size = #row
    for x = 1, row_size do
      tile = tiles[y][x]
      if temp_line[y] and temp_line[y][x] then
        tile1 = temp_line[y][x]
        if tile ~= tile1.repl then
          tile.id, tile1.repl.id = tile1.repl.id, tile.id
        end
        tile.x = tile1.x
        tile.y = tile1.y
        tile.start_x = tile1.start_x
        tile.start_y = tile1.start_y
        tile.type = tile1.type
        tile.id = tile1.id
        tile.effect = tile1.effect
      end
      if tile.done then
        tile.done = nil
      end
    end
  end
  return no_convey
end

function M.approve_cell_effects(field, cells)
  local no_moves
  -- print("BEFORE")
  -- utable.print2d(field, "type")
  -- if field[1][1].id then
  --   utable.print2d(field, "id")
  -- end
  no_moves = M.wind(field, cells)
  no_moves = M.convey(field, cells) and no_moves
  -- print("AFTER")
  -- utable.print2d(field, "type")
  -- if field[1][1].id then
  --   utable.print2d(field, "id")
  -- end
  return no_moves
end

return M
