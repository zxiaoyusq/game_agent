local msgs = require "modules.msgs"
local sizes = require "modules.onet.view.sizes"
local cfg = require "modules.onet.config"
local animate = require "modules.animate"
local data = require "modules.data"

local M = {}

local FRAMES_COUNT = 2
local SPRITE_NAME = "sprite"

local V3ONE = vmath.vector3(1, 1, 1)

local function reset_scale(self, num)
  local frame = self.active_frame[num]
  go.set_scale(V3ONE, frame.id)
end

function M.create(self)
  self.active_frame = {}
  local frame
  for i = 1, FRAMES_COUNT do
    frame = {id = factory.create(msgs.PATH_GAME_LINE_FACTORY), pos = vmath.vector3(0, 0, sizes.Z_LAYERS[5])}
    frame.sprite = msg.url(frame.id)
    frame.sprite.fragment = SPRITE_NAME
    msg.post(frame.id, msgs.PLAY_ANIMATION, {id = cfg.ACTIVE_TILE_FRAME})
    self.active_frame[i] = frame
    M.hide(self, i)
  end
end

function M.show(self, num, pos, with_anim, callback)
  reset_scale(self, num)
  local frame = self.active_frame[num]
  frame.pos.x = pos.x
  frame.pos.y = pos.y
  go.set_position(frame.pos, frame.id)
  if with_anim then
    msg.post(frame.id, msgs.ENABLE)
    animate:sprite_show(frame.sprite, data.CFG.FRAME_SHOW_TIME,
      function()
        if callback then
          callback(self)
        end
      end
    , 0)
  else
    msg.post(frame.id, msgs.ENABLE)
  end
end

function M.hide(self, num, with_anim, callback)
  local frame = self.active_frame[num]
  if with_anim then
    animate:sprite_hide(frame.sprite, data.CFG.FRAME_HIDE_TIME,
      function()
        msg.post(frame.id, msgs.DISABLE)
        if callback then
          callback(self)
        end
      end
    , 0)
  else
    msg.post(frame.id, msgs.DISABLE)
  end
end

function M.hide_animation(self, tiles, callback)
  M.hide(self, 1, true, callback)
  M.hide(self, 2, true, callback)
  animate:obj_bounce_hide(self.active_frame[1].id, nil, data.CFG.TILE_HIDE_TIME)
  animate:obj_bounce_hide(self.active_frame[2].id, nil, data.CFG.TILE_HIDE_TIME)
end

return M
