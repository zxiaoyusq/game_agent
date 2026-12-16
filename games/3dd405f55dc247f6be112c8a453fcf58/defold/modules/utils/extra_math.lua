local extra_math = {}

-- Round the number with needed count of numbers after dot.
-- @param num number for rounding
-- @param idp count of symbols after dot.
function extra_math.round(num, idp)
  local mult = 10^(idp or 0)
  return math.floor(num * mult + 0.5) / mult
end

-- Round the number with needed count of numbers after dot.
-- @param table with drop chance
-- @return index of droped item
function extra_math.random_drop_item(items)
  local sum = 0
  for k, v in pairs(items) do
    sum = sum + v
  end
  local coef = 1 / sum
  local for_result = {}
  for k, v in pairs(items) do
    for_result[k] = items[k] * coef
  end
  sum = 0
  local value = math.random()
  for k, v in pairs(for_result) do
    sum = sum + v
    if value <= sum then
      return k
    end
  end
end

-- Lenght between two points
-- @param x1 x of fist point
-- @param y1 y of fist point
-- @param x2 x of second point
-- @param y2 y of second point
function extra_math.lenght(x1, y1, x2, y2)
  local a, b = x1 - x2, y1 - y2
  return math.sqrt(a * a + b * b)
end

return extra_math
