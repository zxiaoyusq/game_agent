local M = {
  win_x = 0,
  win_y = 0,
  config_x = 0,
  config_y = 0,
  settings_x = 0,
  settings_y = 0,
  fit = {
    sx = 0,
    sy = 0,
    ox = 0,
    oy = 0
  },
  zoom = {
    sx = 0,
    sy = 0,
    ox = 0,
    oy = 0
  },
  stretch = {
    sx = 0,
    sy = 0,
    ox = 0,
    oy = 0
  },
}

M.LANDSCAPE = hash("Landscape")

function M.action_to_mode(action, adj, isSize)
  if not isSize then
    return vmath.vector3(action.screen_x / adj.sx - adj.ox, action.screen_y / adj.sy - adj.oy, 0)
  else
    return vmath.vector3(action.screen_x / adj.sx, action.screen_y / adj.sy, 0)
  end
end

function M.world_to_mode(pos, adj)
  return vmath.vector3((pos.x + adj.ox) * adj.sx, (pos.y + adj.oy) * adj.sy, 0)
end

function M.screen_to_gui(pos, adj, isSize)
  -- note, this converts from action.screen_x/screen_y, not action.x/y
  if not isSize then
    pos.x = pos.x / adj.sx - adj.ox
    pos.y = pos.y / adj.sy - adj.oy
  else -- if you're converting to a GUI -size- rather than a position, you don't want the offset
    pos.x = pos.x / adj.sx
    pos.y = pos.y / adj.sy
  end
end

return M
