local M = {}

local msgs = require "modules.msgs"
local cfg = require "modules.onet.config"
local snd = require "modules.sounds.snd"
local tiles = require "modules.onet.view.tiles"

local EXPL_SPRITE = hash("play_bomb_effect")
local EXPL_PAUSE = 0.25
local shake_duration = {duration = 20}

function M.show_explosions(self, specials, cb)
  local num = 0
  local pos
  local counter = function()
    num = num - 1
    if num == 0 then
      timer.delay(1, false, cb)
    end
  end

  for k, special in pairs(specials) do
    if k == cfg.SPECIAL_BOMB_TYPE then
      for key, v in ipairs(special) do
        for i, id in ipairs(v.id) do
          local tile = self.tiles[id]
          pos = go.get_position(tile.id)
          tile.pos = pos
          pos.z = 0.95
          go.set_position(pos, tile.id)
          timer.delay(num * EXPL_PAUSE, false,
            function()
              msg.post(msgs.PATH_GAME_CAMERA, msgs.C_CAMERA_SHAKE, shake_duration)
              particlefx.stop(tile.fx.fx)
              factory.create(msgs.PATH_BOMB_EXPL_FX_FACTORY, tile.pos)
              msg.post(tile.label, msgs.DISABLE)
              msg.post(tile.effect_sprite, msgs.DISABLE)
              msg.post(tile.sprite, msgs.DISABLE)
              msg.post(tile.bkg, msgs.PLAY_ANIMATION, {id = EXPL_SPRITE})
              snd.play_snd(snd.data.SND.game_m_bomb_explosion)
              tiles.neighbors_reaction(self, tile, "bomb", 2)
              counter()
            end
          )
          num = num + 1
        end
      end
    end
  end
end

return M
