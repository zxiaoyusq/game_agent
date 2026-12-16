local M = {}

local function isPathClear(x1, y1, x2, y2, field)
  local step
  if x1 ~= x2 then
    step = x1 > x2 and - 1 or 1
    for i = x1, x2, step do
      if field[y1][i].type ~= 0 then
        return false
      end
    end
  else
    step = y1 > y2 and - 1 or 1
    for i = y1, y2, step do
      if field[i][x1].type ~= 0 then
        return false
      end
    end
  end
  return true
end

local function buildPath(x1, y1, x2, y2, index, saveto)
  if saveto then
    saveto[index].from.x = x1
    saveto[index].from.y = y1
    saveto[index].to.x = x2
    saveto[index].to.y = y2
  end
end

function M.find_path(x1, y1, x2, y2, field, saveto)
  local type1, type2
  type1, type2 = field[y1][x1].type, field[y2][x2].type
  field[y1][x1].type = 0
  field[y2][x2].type = 0
  local from = x1 < x2 and x1 or x2
  local to = x1 > x2 and x1 or x2
  for i = from, to do
    if isPathClear(x1, y1, i, y1, field) and isPathClear(i, y1, i, y2, field) and isPathClear(i, y2, x2, y2, field) then
      buildPath(x1, y1, i, y1, 1, saveto)
      buildPath(i, y1, i, y2, 2, saveto)
      buildPath(i, y2, x2, y2, 3, saveto)
      field[y1][x1].type = type1
      field[y2][x2].type = type2
      return true
    end
  end
  for i = from - 1, 1, - 1 do
    if isPathClear(x1, y1, i, y1, field) and isPathClear(i, y1, i, y2, field) and isPathClear(i, y2, x2, y2, field) then
      buildPath(x1, y1, i, y1, 1, saveto)
      buildPath(i, y1, i, y2, 2, saveto)
      buildPath(i, y2, x2, y2, 3, saveto)
      field[y1][x1].type = type1
      field[y2][x2].type = type2
      return true
    end
  end
  for i = to + 1, #field[1] do
    if isPathClear(x1, y1, i, y1, field) and isPathClear(i, y1, i, y2, field) and isPathClear(i, y2, x2, y2, field) then
      buildPath(x1, y1, i, y1, 1, saveto)
      buildPath(i, y1, i, y2, 2, saveto)
      buildPath(i, y2, x2, y2, 3, saveto)
      field[y1][x1].type = type1
      field[y2][x2].type = type2
      return true
    end
  end
  from = y1 < y2 and y1 or y2
  to = y1 > y2 and y1 or y2
  for j = from, to do
    if isPathClear(x1, y1, x1, j, field) and isPathClear(x1, j, x2, j, field) and isPathClear(x2, j, x2, y2, field) then
      buildPath(x1, y1, x1, j, 1, saveto)
      buildPath(x1, j, x2, j, 2, saveto)
      buildPath(x2, j, x2, y2, 3, saveto)
      field[y1][x1].type = type1
      field[y2][x2].type = type2
      return true
    end
  end
  for j = from - 1, 1, - 1 do
    if isPathClear(x1, y1, x1, j, field) and isPathClear(x1, j, x2, j, field) and isPathClear(x2, j, x2, y2, field) then
      buildPath(x1, y1, x1, j, 1, saveto)
      buildPath(x1, j, x2, j, 2, saveto)
      buildPath(x2, j, x2, y2, 3, saveto)
      field[y1][x1].type = type1
      field[y2][x2].type = type2
      return true
    end
  end
  for j = to + 1, #field do
    if isPathClear(x1, y1, x1, j, field) and isPathClear(x1, j, x2, j, field) and isPathClear(x2, j, x2, y2, field) then
      buildPath(x1, y1, x1, j, 1, saveto)
      buildPath(x1, j, x2, j, 2, saveto)
      buildPath(x2, j, x2, y2, 3, saveto)
      field[y1][x1].type = type1
      field[y2][x2].type = type2
      return true
    end
  end
  field[y1][x1].type = type1
  field[y2][x2].type = type2
  return false
end

return M
