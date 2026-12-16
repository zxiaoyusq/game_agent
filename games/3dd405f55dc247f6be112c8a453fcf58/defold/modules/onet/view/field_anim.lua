local animate = require "modules.animate"

local M = {}

local V3_ZERO = vmath.vector3(0, 0, 0)
local PROP_SCALE = hash("scale")

local counter, end_counted, end_callback

local function play_anim_show(item, time, easing, delay)
  go.set(item, PROP_SCALE, V3_ZERO)
  animate.obj_bounce_show(nil, item,
    function()
      end_counted = end_counted + 1
      if end_counted == counter then
        if end_callback then
          local cc = end_callback
          end_callback = nil
          cc()
        end
      end
    end
  , time, easing, delay)
end

local function play_anim_hide(item, time, easing, delay)
  animate.obj_bounce_hide(nil, item,
    function()
      end_counted = end_counted + 1
      if end_counted == counter then
        if end_callback then
          local cc = end_callback
          end_callback = nil
          cc()
        end
      end
    end
  , time, easing, delay)
end

function M.show_random_anim(self, delay, tiles, frames, callback)
  counter = 0
  end_counted = 0
  end_callback = callback
  local second_d
  for k, v in pairs(tiles) do
    for index, tile in pairs(v) do
      if tile.id then
        second_d = delay + math.random() / 2
        counter = counter + 1
        play_anim_show(tile.id, 0.1, go.EASING_OUTSINE, second_d)
      end
    end
  end
  for index, frame in pairs(frames) do
    if frame and frame.id then
      second_d = math.random(0, delay)
      counter = counter + 1
      play_anim_show(frame.id, 0.1, go.EASING_OUTSINE, second_d)
    end
  end
  if self.tiles_fx then
    for k, v in pairs(self.tiles_fx) do
      timer.delay(delay, false,
        function()
          particlefx.play(v.fx)
        end
      )
    end
  end
end

function M.hide(self, delay, tiles, frames, callback, without_tile_icons)
  delay = delay or 0
  counter = 0
  end_counted = 0
  end_callback = callback
  local icons = self.cell_icons
  if not without_tile_icons then
    for index, icon in pairs(icons) do
      if icon and icon.id then
        counter = counter + 1
        play_anim_hide(icon.id, 0.1, go.EASING_INSINE, delay)
      end
    end
  end
  for k, v in pairs(tiles) do
    for index, tile in pairs(v) do
      if tile and tile.id then
        counter = counter + 1
        play_anim_hide(tile.id, 0.1, go.EASING_INSINE, delay)
      end
    end
  end
  for index, frame in pairs(frames) do
    if frame and frame.id then
      counter = counter + 1
      play_anim_hide(frame.id, 0.1, go.EASING_INSINE, delay)
    end
  end
  if self.tiles_fx then
    for k, v in pairs(self.tiles_fx) do
      particlefx.stop(v.fx)
    end
  end
end

function M.show(self, delay, tiles, frames, callback)
  counter = 0
  end_counted = 0
  end_callback = callback
  local icons = self.cell_icons
  local extra_delay = icons[1].active and 0.7 or 0.1
  for k, icon in pairs(icons) do
    if icon and icon.id then
      counter = counter + 1
      play_anim_show(icon.id, 0.1, go.EASING_OUTSINE, delay)
    end
  end
  for k, v in pairs(tiles) do
    for index, tile in pairs(v) do
      if tile and tile.id then
        counter = counter + 1
        play_anim_show(tile.id, 0.1, go.EASING_OUTSINE, delay + extra_delay)
      end
    end
  end
  for index, frame in pairs(frames) do
    if frame.id then
      counter = counter + 1
      play_anim_show(frame.id, 0.1, go.EASING_OUTSINE, delay + extra_delay)
    end
  end
  if self.tiles_fx then
    for k, v in pairs(self.tiles_fx) do
      timer.delay(delay, false,
        function()
          particlefx.play(v.fx)
        end
      )
    end
  end
end

return M
