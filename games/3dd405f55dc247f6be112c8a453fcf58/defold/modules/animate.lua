local M = {}

local PATH_COMP = "#"

M.PROP_POSITION = hash("position")
M.PROP_POSITION_Y = hash("position.y")
local PROP_SCALE_X = hash("scale.x")
local PROP_SCALE_Y = hash("scale.y")
local PROP_SCALE = hash("scale")
local PROP_TINT = hash("tint")
local TINT_SHOW = vmath.vector4(1, 1, 1, 1)
local TINT_HIDE = vmath.vector4(1, 1, 1, 0)
M.V3_ZERO = vmath.vector3(0, 0, 0)
M.V3_ONE = vmath.vector3(1, 1, 1)

M.TIMER = hash("timer")

function M.obj_shake(self, obj, callback, str, time)
  str = str or - 30
  time = time or 0.25
  local pos = go.get_position(obj)
  pos.x = pos.x + str
  go.animate(obj, M.PROP_POSITION, go.PLAYBACK_ONCE_BACKWARD,
    pos, go.EASING_INELASTIC, time, 0,
    function()
      if callback then
        callback(self)
      end
  end)
end

function M.obj_cancel_scale(self, obj)
  go.cancel_animations(obj, PROP_SCALE)
  go.animate(obj, PROP_SCALE, go.PLAYBACK_ONCE_FORWARD, M.V3_ONE, go.EASING_INSINE, 0.1)
end

function M.obj_attension(obj, time, scale_coef)
  scale_coef = scale_coef or 1.1
  local scale = go.get_scale(obj)
  scale.x = scale.x * scale_coef
  scale.y = scale.y * scale_coef
  time = time or 0.4
  go.animate(obj, PROP_SCALE, go.PLAYBACK_LOOP_PINGPONG, scale, go.EASING_INOUTSINE, time, 0)
end

function M.obj_fly_to(self, obj, to_pos, speed, callback, delay, easing)
  easing = easing or go.EASING_OUTSINE
  delay = delay or 0
  local time = vmath.length(to_pos - go.get_position(obj)) / 100 / speed
  go.animate(obj, M.PROP_POSITION, go.PLAYBACK_ONCE_FORWARD, to_pos, easing, time, delay,
    function()
      if callback then
        callback(self, obj)
      end
  end)
end

function M.obj_flip(self, obj, middle_callback, callback, speed)
  speed = speed or 0.1
  local scale = go.get_scale(obj)
  go.animate(obj, PROP_SCALE_X, go.PLAYBACK_ONCE_FORWARD, 0, go.EASING_LINEAR, speed, 0,
    function()
      if middle_callback then
        middle_callback(self)
      end
      go.animate(obj, PROP_SCALE_X, go.PLAYBACK_ONCE_FORWARD, scale.x, go.EASING_LINEAR, speed, 0,
        function()
          if callback then
            callback(self)
          end
      end)
  end)
end

function M.obj_bounce_hide(self, obj, callback, time, easing, delay)
  time = time or 0.1
  delay = delay or 0
  easing = easing or go.EASING_INBACK
  go.animate(obj, PROP_SCALE, go.PLAYBACK_ONCE_FORWARD, M.V3_ZERO, easing, time, delay,
    function()
      if callback then
        callback(self)
      end
    end
  )
end

function M.obj_bounce_show(self, obj, callback, time, easing, delay)
  time = time or 0.1
  easing = easing or go.EASING_OUTBACK
  delay = delay or 0
  go.animate(obj, PROP_SCALE, go.PLAYBACK_ONCE_FORWARD, M.V3_ONE, easing, time, delay,
    function()
      if callback then
        callback(self)
      end
    end
  )
end

function M.obj_touch(self, obj, callback, time)
  time = time or 0.15
  go.animate(obj, M.PROP_POSITION_Y, go.PLAYBACK_ONCE_PINGPONG, go.get_position(obj).y + 8, go.EASING_INOUTSINE, time, 0,
    function()
      if callback then
        callback(self, obj)
      end
    end
  )
  go.animate(obj, PROP_SCALE_Y, go.PLAYBACK_ONCE_PINGPONG, go.get_scale(obj).y * 1.1, go.EASING_INOUTSINE, time, 0)
end

function M.sprite_show(self, spr, time, callback, delay, easing, color)
  time = time or 0.4
  easing = easing or go.EASING_OUTSINE
  delay = delay or 0
  go.set(spr, PROP_TINT, TINT_HIDE)
  go.animate(spr, PROP_TINT, go.PLAYBACK_ONCE_FORWARD, color or TINT_SHOW, easing, time, delay,
    function()
      if callback then
        callback(self)
      end
  end)
end

function M.sprite_hide(self, spr, time, callback, delay, easing, color)
  time = time or 0.4
  easing = easing or go.EASING_INSINE
  delay = delay or 0
  go.set(spr, PROP_TINT, color or TINT_SHOW)
  go.animate(spr, PROP_TINT, go.PLAYBACK_ONCE_FORWARD, TINT_HIDE, easing, time, delay,
    function()
      if callback then
        callback(self)
      end
  end)
end

function M.sprite_blink(self, spr, time_show, time_hide, callback)
  time_show = time_show or 0.4
  time_hide = time_hide or 0.4
  M.sprite_show(self, spr, time_show,
    function()
      M.sprite_hide(self, spr, time_hide,
        function()
          if callback then
            callback(self)
          end
        end
      )
    end
  )
end

return M
