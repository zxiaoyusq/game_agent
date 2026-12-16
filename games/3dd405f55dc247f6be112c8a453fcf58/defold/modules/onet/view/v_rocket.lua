local M = {}

local animate = require "modules.animate"
local msgs = require "modules.msgs"
local cfg = require "modules.onet.config"
local tiles = require "modules.onet.view.tiles"
local data = require "modules.data"
local helper = require "modules.render.helper"
local frames = require "modules.onet.view.frames"
local snd = require "modules.sounds.snd"

local points
local shake_duration = {duration = 6}

function M.init(self)
  points = {
    vmath.vector3(0, - helper.config_y / 2, 0),
    vmath.vector3(helper.config_x / 2, - helper.config_y / 2, 0),
    vmath.vector3(helper.config_x, - helper.config_y / 2, 0),
    vmath.vector3(0, helper.config_y * 1.5, 0),
    vmath.vector3(helper.config_x / 2, helper.config_y * 1.5, 0),
    vmath.vector3(helper.config_x, helper.config_y * 1.5, 0),
  }
end

function M.run(self, response, scheme, cb, cb_step)
  if response.no_moves then
    return
  end
  frames.hide(self, 1, true)
  local num = 0
  local fx, tile
  msg.post(msgs.PATH_GAME_DARK, msgs.ENABLE)
  animate.sprite_show(self, msgs.PATH_GAME_DARK, 0.4, nil, nil, nil, cfg.GAME_SHADOW)
  local counter = function()
    num = num - 1
    if num == 0 then
      animate.sprite_hide(self, msgs.PATH_GAME_DARK, 0.4,
        function()
          for k, v in pairs(response.rockets) do
            tile = self.tiles[v.id]
            go.set_position(tile.z_before, tile.id)
          end
          tiles.unfreez(self, response.unfreez)
          msg.post(msgs.PATH_GAME_DARK, msgs.DISABLE)
          cb(self)
        end,
      nil, nil, cfg.GAME_SHADOW)
    end
  end

  for k, v in pairs(response.rockets) do
    num = num + 1
    tile = self.tiles[v.id]
    tile.enable = false
    tile.z_before = go.get_position(tile.id)
    local new = vmath.vector3(tile.z_before)
    new.z = 0.95
    go.set_position(new, tile.id)
    fx = factory.create(msgs.PATH_ROCKET_FX_FACTORY, points[num])
    animate.obj_fly_to(self, fx, new, 7,
      function(_, obj)
        go.delete(obj)
        fx = factory.create(msgs.PATH_ROCKET_EXPL_FX_FACTORY, new)
        msg.post(msgs.PATH_GAME_CAMERA, msgs.C_CAMERA_SHAKE, shake_duration)
        cb_step(k)
        snd.play_snd(snd.data.SND.booster_rocket)
        if cfg.EFFECT_TAP[self.tiles[v.id].effect] then
          local tl = self.tiles[v.id]
          tl.effect = scheme[tl.y][tl.x].effect
          tiles.update_tile_effect(self, tl, tl.effect_sprite)
          tl.enable = true
          counter()
        else
          animate:obj_bounce_hide(self.tiles[v.id].id,
            function()
              tiles.destroy_tile(self, self.tiles[v.id])
              counter()
            end
          , data.CFG.TILE_HIDE_TIME)
        end
      end,
    0, go.EASING_INOUTSINE)
  end
end

return M
