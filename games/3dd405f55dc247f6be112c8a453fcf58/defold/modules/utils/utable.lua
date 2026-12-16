local M = {}
M.TABLE = "table"

--- Shuffle the table
-- @param _table    Table for shuffle
function M.shuffle(_table)
  local rand = math.random
  local iterations = #_table
  local j
  for i = iterations, 2, - 1 do
    j = rand(i)
    _table[i], _table[j] = _table[j], _table[i]
  end
end

--- Find index of table element by key
-- @param _table    Table for search
-- @param key    What key we try to find
-- @return index of element if it exist on nil
function M.find_index_by_key(_table, key)
  local i = 0
  for k, v in pairs(_table) do
    i = i + 1
    if k == key then
      return i
    end
  end
  return nil
end

--- Find index of array element
-- @param _table    Table for search
-- @param key    The value which key we try to find
-- @return index of element if it exist on nil
function M.find_key_by_value(_table, value)
  if _table == nil then
    return nil
  end
  for k, v in pairs(_table) do
    if v == value then
      return k
    end
  end
  return nil
end

--- Find element of table by value in field
-- @param _table    Table for search
-- @param field    Field for a value searching
-- @param value    Value for equal check
---@return table index of element if it exist on nil
function M.find_element_by_value_in_field(_table, field, value)
  if _table == nil then
    return nil
  end
  for k, v in pairs(_table) do
    if type(v) == M.TABLE and v[field] == value then
      return v
    end
  end
  return nil
end

--- Find element of table by value in field
-- @param _table    Table for search
-- @param field    Field for a value searching
-- @param value    Value for equal check
-- @return index of element if it exist on nil
function M.find2d_element_by_value_in_field(_table, field, value)
  if _table == nil then
    return nil
  end
  for k1, v1 in pairs(_table) do
    for k, v in pairs(v1) do
      if type(v) == M.TABLE and v[field] == value then
        return v
      end
    end
  end
  return nil
end

--- Convert table to 2d table
-- @param _table   Table for conversion
-- @param width    Table width
-- @return height   Table height
function M.to_2d_table(_table, width, height)
  local index = 0
  local result = {}
  for i = 1, height do
    result[i] = {}
    for j = 1, width do
      index = index + 1
      result[i][j] = _table[index]
    end
  end
  return result
end

--- Copy 3d table
-- @param _table   Table for copy
function M.copy_3d_table(_table)
  local copy = {}
  local row, item, row_size
  local table_size = #_table
  for y = 1, table_size do
    row = _table[y]
    row_size = #row
    copy[y] = {}
    for x = 1, row_size do
      item = row[x]
      copy[y][x] = {}
      for key, value in pairs(item) do
        copy[y][x][key] = value
      end
    end
  end
  return copy
end

--- DeepCopy table
---@param orig table for deep copy
function M.deepcopy(orig)
    local orig_type = type(orig)
    local copy
    if orig_type == M.TABLE then
      copy = {}
      for orig_key, orig_value in next, orig, nil do
        copy[M.deepcopy(orig_key)] = M.deepcopy(orig_value)
      end
      setmetatable(copy, M.deepcopy(getmetatable(orig)))
    else -- number, string, boolean, etc
      copy = orig
    end
    return copy
end
  
--- Copy table, igone internal tables
---@param orig table for copy
function M.copy(orig)
    local copy = {}
    for k, v in pairs(orig) do
      if type(v) ~= M.TABLE then
        copy[k] = copy
      end
    end
    return copy
end

--- Merge table2 into table1
-- @param t1 - merge into this table1
-- @param t2 - merge this table
-- @return result table = t1
function M.table_merge(t1, t2)
  for k, v in pairs(t2) do
    if type(v) == M.TABLE then
      if type(t1[k] or false) == M.TABLE then
        M.table_merge(t1[k] or {}, t2[k] or {})
      else
        t1[k] = v
      end
    else
      t1[k] = v
    end
  end
  return t1
end

--- Merge only new fields of table2 into table1
-- @param t1 - merge into this table1
-- @param t2 - merge this table
-- @return result table = t1
function M.table_merge_only_new(t1, t2)
  for k, v in pairs(t2) do
    if type(v) == M.TABLE then
      if type(t1[k] or false) == M.TABLE then
        M.table_merge_only_new(t1[k] or {}, t2[k] or {})
      else
        if t1[k] == nil then
          t1[k] = v
        end
      end
    else
      if t1[k] == nil then
        t1[k] = v
      end
    end
  end
  return t1
end

--- Print 2d Array
-- @param _table   Table for print
-- @param variable_name   variable to print
function M.print2d(_table, variable_name)
  local str = "\n "
  if variable_name then
    for y, row in ipairs(_table) do
      for x, obj in ipairs(row) do
        str = str..tostring(obj[variable_name]).."\t"
      end
      str = str.."\n "
    end
  else
    for y, row in ipairs(_table) do
      for x, obj in ipairs(row) do
        str = str..obj.."\t"
      end
      str = str.."\n "
    end
  end
  print(str)
  return str
end

--- Convert table to string
-- @param new_line  - new line symbol
-- @param space  - new line symbol
-- @param brace_l  - left brace symbol
-- @param brace_r  - right brace symbol
-- @return string of the table data
function M.tostring(t, new_line, space, brace_l, brace_r)
  new_line = new_line or "\n"
  space = space or " "
  brace_l = brace_l or "{"
  brace_r = brace_r or "}"
  if type(t) ~= 'table' then
    return tostring(t)
  else
    local s = ''
    local i = 1
    while t[i] ~= nil do
      if #s ~= 0 then s = s..','..space..new_line end
      s = s..M.tostring(t[i])
      i = i + 1
    end
    for k, v in pairs(t) do
      if type(k) ~= 'number' or k > i then
        if #s ~= 0 then s = s..','..space..new_line end
        local key = type(k) == 'string' and k or '['..M.tostring(k)..']'
        s = s..key..'='..M.tostring(v)
      end
    end
    return brace_l..new_line..s..new_line..brace_r
  end
end

---https://stackoverflow.com/questions/6075262/lua-table-tostringtablename-and-table-fromstringstringtable-functions
---Information looks better than in `tostring`
---@param val table
---@param name string|nil table name
---@param skipnewlines boolean
---@param depth number indent depth
---@return string
function M.serialize_table(val, name, skipnewlines, depth)
    skipnewlines = skipnewlines or false
    depth = depth or 0
    local tmp = string.rep("  ", depth)
    if name then
        tmp = tmp .. name .. " = "
    end
    if type(val) == "table" then
        tmp = tmp .. "{" .. (not skipnewlines and "\n" or "")
        for k, v in pairs(val) do
            tmp = tmp .. M.serialize_table(v, k, skipnewlines, depth + 1) .. "," .. (not skipnewlines and "\n" or "")
        end
        tmp = tmp .. string.rep("  ", depth) .. "}"
    elseif type(val) == "number" then
        tmp = tmp .. tostring(val)
    elseif type(val) == "string" then
        tmp = tmp .. string.format("%q", val)
    elseif type(val) == "boolean" then
        tmp = tmp .. (val and "true" or "false")
    else
        tmp = tmp .. "\"[inserializeable datatype:" .. type(val) .. "]\""
    end
    return tmp
end

--- Merge tables
-- @param tables for merge
-- @return new merged table
function M.merge(...)
  local tables = {...}
  local result = {}
  for k, v in pairs(tables) do
    for k1, el in pairs(v) do
      if not M.find_key_by_value(result, el) then
        result[#result + 1] = el
      end
    end
  end
  return result
end

return M
