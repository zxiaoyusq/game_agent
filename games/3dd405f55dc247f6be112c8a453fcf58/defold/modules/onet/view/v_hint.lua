local M = {}

local animate = require "modules.animate"
local sizes = require "modules.onet.view.sizes"
local msgs = require "modules.msgs"
local cfg = require "modules.onet.config"

local points, particles

function M.restart(self)
  M.cancel_hint_anim(self)
  for i = 1, 4 do
    particles[i] = {}
  end
end

function M.init(self)
  self.hint_tiles_ids = {
    [1] = nil,
    [2] = nil,
  }
  local x_half, y_half = sizes.CELL_SIZE.x / 2, sizes.CELL_SIZE.y / 2
  points = {
    vmath.vector3(- x_half, y_half, 0),
    vmath.vector3(- x_half, - y_half, 0),
    vmath.vector3(x_half, - y_half, 0),
    vmath.vector3(x_half, y_half, 0)
  }
  particles = {}
  M.restart(self)
end

local function move_particle(fx)
  local num = fx.num + 1
  num = num > #particles and 1 or num
  fx.num = num
  animate.obj_fly_to(nil, fx.fx, points[num], cfg.HINT_PARTICLE_SPEED,
    function()
      move_particle(fx)
    end,
  0, go.EASING_LINEAR)
end

function M.hint(self, response)
  if response.no_moves then
    return
  end
  M.cancel_hint_anim(self)
  self.hint_tiles_ids[1] = self.tiles[response.clicked_tiles[1].id].id
  self.hint_tiles_ids[2] = self.tiles[response.clicked_tiles[2].id].id
  local fx, num, ht
  for i = 1, 4 do
    ht = i < 3 and 1 or 2
    num = (i%2 + 1) * 2
    fx = factory.create(msgs.PATH_HINT_FX_FACTORY, points[num])
    msg.post(fx, msgs.SET_PARENT, {parent_id = self.hint_tiles_ids[ht], keep_world_transform = 0})
    particles[i].fx = fx
    particles[i].num = num
    move_particle(particles[i])
  end
end

function M.cancel_hint_anim(self)
  if self.hint_tiles_ids[1] then
    self.hint_tiles_ids[1] = nil
    self.hint_tiles_ids[2] = nil
    for i = 1, 4 do
      go.delete(particles[i].fx)
    end
  end
end

return M
