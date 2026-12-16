local msgs = require "modules.msgs"
local sizes = require "modules.onet.view.sizes"
local cfg = require "modules.onet.config"
local animate = require "modules.animate"
local data = require "modules.data"

local M = {}

local LINES_COUNT = 3
local SPRITE_NAME = "sprite"

function M.create(self)
  self.lines = {}
  local line
  for i = 1, LINES_COUNT do
    line = {id = factory.create(msgs.PATH_GAME_LINE_FACTORY), pos = vmath.vector3()}
    line.sprite = msg.url(line.id)
    line.sprite.fragment = SPRITE_NAME
    msg.post(line.id, msgs.DISABLE)
    self.lines[i] = line
  end
  self.dots = {}
  local dot
  for i = 1, LINES_COUNT - 1 do
    dot = {id = factory.create(msgs.PATH_GAME_LINE_FACTORY), pos = vmath.vector3()}
    dot.sprite = msg.url(dot.id)
    dot.sprite.fragment = SPRITE_NAME
    msg.post(dot.id, msgs.DISABLE)
    msg.post(dot.id, msgs.PLAY_ANIMATION, {id = cfg.TILE_TURN})
    self.dots[i] = dot
  end
end

function M.draw(self, path)
  local line, dot, rot, len
  local count = 0
  for index, step in pairs(path) do
    if step.from ~= step.to then
      count = count + 1
      line = self.lines[index]
      sizes.get_position(step.from.x, step.from.y, sizes.Z_LAYERS[3], line.pos)
      rot, len = sizes.get_line_rotation(step.from, step.to)
      go.set(line.id, msgs.PROP_EULER_Z, rot)
      go.set(line.id, msgs.PROP_SCALE_Y, len)
      go.set_position(line.pos, line.id)
      msg.post(line.id, msgs.ENABLE)
      animate.sprite_blink(self, line.sprite, data.CFG.FRAME_SHOW_TIME, data.CFG.FRAME_HIDE_TIME)
      if count > 1 then
        dot = self.dots[count - 1]
        sizes.get_position(step.from.x, step.from.y, sizes.Z_LAYERS[4], dot.pos)
        go.set_position(dot.pos, dot.id)
        animate.sprite_blink(self, dot.sprite, data.CFG.FRAME_SHOW_TIME, data.CFG.FRAME_HIDE_TIME)
        msg.post(dot.id, msgs.ENABLE)
      end
    end
  end
end

return M
