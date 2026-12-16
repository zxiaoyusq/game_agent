local M = {}

local cfg = require "modules.onet.config"
local msgs = require "modules.msgs"
local sizes = require "modules.onet.view.sizes"
local animate = require "modules.animate"
local data = require "modules.data"
local formats = require "modules.utils.formats"
local stats_hub = require "modules.save_data.stats_hub"
local user_data = require "modules.save_data.user_data"
local snd = require "modules.sounds.snd"
local utable = require "modules.utils.utable"

local SPRITE_NAME = "sprite"
local EFFECT_SPRITE_NAME = "effect"
local LABEL_NAME = "label"
local BKG = "bkg"

local level = user_data.level

local function hide_tile(self, tile, callback)
    if tile and self.tiles[tile.index] and self.tiles[tile.index].enable then
        self.tiles[tile.index].enable = false
        animate:obj_bounce_hide(tile.id,
            function()
                M.destroy_tile(self, tile)
                callback(self)
            end
        , data.CFG.TILE_HIDE_TIME)
    else
        callback(self)
    end
end

M.remove_effect = {}

M.remove_effect[cfg.TILE_TYPE_UNKNOWN] = function(self, tiles_table, cb)
  for k, tile in pairs(tiles_table) do
    msg.post(tile.effect_sprite, msgs.DISABLE)
    factory.create(msgs.PATH_UNKNOWN_CRASH_FX_FACTORY, tile.pos)
    tile.effect = cfg.TILE_TYPE_SIMPLE
    cb()
  end
end

function M.create(self)
  self.tiles = {}
  local temPATH_OBJ, sprt, eff, label, bkg
  for index = 1, data.CFG.FIELD_MAX do
    temPATH_OBJ = factory.create(msgs.PATH_GAME_OBJECTS_FACTORY)
    msg.post(temPATH_OBJ, msgs.DISABLE)
    sprt = msg.url(temPATH_OBJ)
    sprt.fragment = SPRITE_NAME
    eff = msg.url(temPATH_OBJ)
    eff.fragment = EFFECT_SPRITE_NAME
    label = msg.url(temPATH_OBJ)
    label.fragment = LABEL_NAME
    bkg = msg.url(temPATH_OBJ)
    bkg.fragment = BKG
    self.tiles[index] = {
      type = 0,
      id = temPATH_OBJ,
      pos = 0,
      x = 0, y = 0,
      index = index,
      enable = false,
      sprite = sprt,
      effect = 0,
      effect_sprite = eff,
      label = label,
      bkg = bkg
    }
  end
  self.tiles_fx = {}
end

function M.update_tile_effect(self, tile, sprite, is_animate)
  if tile.effect == cfg.TILE_TYPE_ICE then
    msg.post(sprite, msgs.ENABLE)
    msg.post(sprite, msgs.PLAY_ANIMATION, {id = cfg.EFFECT_SPRITES[cfg.TILE_TYPE_ICE]})
  elseif tile.effect == cfg.TILE_TYPE_UNKNOWN then
    msg.post(sprite, msgs.ENABLE)
    msg.post(sprite, msgs.PLAY_ANIMATION, {id = cfg.EFFECT_SPRITES[cfg.TILE_TYPE_UNKNOWN]})
  else
    msg.post(sprite, msgs.DISABLE)
    if is_animate then
      factory.create(msgs.PATH_ICE_CRASH_FX_FACTORY, tile.pos)
      snd.play_snd(snd.data.SND.game_m_ice_crash)
    end
  end
end

function M.unfreez(self, tiles_table)
  local tile
  for index, item in ipairs(tiles_table) do
    tile = self.tiles[item.id]
    tile.effect = item.effect
    animate.obj_touch(self, tile.id)
    M.update_tile_effect(self, tile, tile.effect_sprite, true)
  end
end

local function get_icon_name(type)
  for i = type.lvl, 0, - 1 do
    if cfg.TILE_SPRITES[type.col][type.num][i] then
      return cfg.TILE_SPRITES[type.col][type.num][i]
    end
  end
end

local function get_prev_icon(tile)
  local type, effect = tile.type, tile.effect
  local name1, name2
  if stats_hub.stats.just_upd[type.col] and stats_hub.stats.just_upd[type.col][type.num] then
    local new_type = {num = type.num, col = type.col, lvl = stats_hub.stats.just_upd[type.col][type.num]}
    name1 = get_icon_name(new_type)
    name2 = get_icon_name(type)
    if effect == cfg.TILE_TYPE_UNKNOWN then
      name1, name2 = name2, nil
    end
    return name1, name2
  end
  name1 = get_icon_name(type)
  name2 = nil
  return name1, name2
end

function M.init(self, scheme, is_need_to_hide_tiles)
  local temPATH_OBJ, pos
  local index = 0
  local anim_table = {id = nil}
  local V3_ZERO = vmath.vector3(0, 0, 0)
  local row, tile, row_size
  local scheme_size = #scheme
  for y = 1, scheme_size do
    row = scheme[y]
    row_size = #row
    for x = 1, row_size do
      tile = row[x]
      index = index + 1
      pos = sizes.get_position(x, y, sizes.Z_LAYERS[4])
      temPATH_OBJ = self.tiles[tile.id]
      if tile.type ~= cfg.CELL_NO and tile.type.col ~= cfg.CELL_TYPES then
        local name, next_frame_name = get_prev_icon(tile)
        msg.post(temPATH_OBJ.id, msgs.ENABLE)
        msg.post(temPATH_OBJ.label, msgs.DISABLE)
        go.set_position(pos, temPATH_OBJ.id)
        anim_table.id = name
        temPATH_OBJ.just_upd = next_frame_name
        msg.post(temPATH_OBJ.sprite, msgs.PLAY_ANIMATION, anim_table)
        if tile.type.lvl >= 1 and tile.type.col >= 1  then
          sprite.set_scale(temPATH_OBJ.sprite, vmath.vector3(0.5, 0.5, 1))
        else
          sprite.set_scale(temPATH_OBJ.sprite, vmath.vector3(1, 1, 1))
        end
        temPATH_OBJ.enable = true
      else
        temPATH_OBJ.enable = false
        msg.post(temPATH_OBJ.id, msgs.DISABLE)
      end
      if is_need_to_hide_tiles then
        go.set(temPATH_OBJ.id, msgs.PROP_SCALE, V3_ZERO)
      end
      M.update_tile_effect(self, tile, temPATH_OBJ.effect_sprite)
      temPATH_OBJ.type = tile.type
      temPATH_OBJ.pos = pos
      temPATH_OBJ.x = x
      temPATH_OBJ.y = y
      temPATH_OBJ.index = tile.id
      temPATH_OBJ.effect = tile.effect
      temPATH_OBJ.fx = nil
    end
  end
end

function M.specials_update(self, specials, is_need_sound)
  local item, fx
  local fx_counter = 1
  for k, special in pairs(specials) do
    if k == cfg.SPECIAL_BOMB_TYPE then
      for key, v in ipairs(special) do
        for i, id in ipairs(v.id) do
          item = self.tiles[id]
          if not self.tiles_fx[fx_counter] then
            fx = {id = factory.create(msgs.PATH_BOMB_BAKER_FX_FACTORY)}
            self.tiles_fx[fx_counter] = fx
            fx.fx = msg.url()
            fx.fx.path = fx.id
            fx.fx.fragment = "particle_fx"
            particlefx.stop(fx.fx)
          end
          item.fx = self.tiles_fx[fx_counter]
          msg.post(item.fx.id, msgs.SET_PARENT, {parent_id = item.id, keep_world_transform = 0})
          fx_counter = fx_counter + 1
          msg.post(item.label, msgs.ENABLE)
          local time = formats.add_prefix_zeros(v.timer, 2)
          label.set_text(item.label, time)
          if is_need_sound then
            snd.play_snd(snd.data.SND.game_m_bomb_counter)
          end
        end
      end
    end
  end
end

function M.up_neighbor_reaction(self, tile)
  local h = #level.curr_data.tiles.scheme
  local fy = tile.y - 1
  if fy > 0 and fy <= h then
    local m_item = level.curr_data.tiles.scheme[fy][tile.x]
    local v_tile = self.tiles[m_item.id]
    local posy = v_tile.pos.y + cfg.TAP_REACTION_POWER
    go.cancel_animations(v_tile.id, animate.PROP_POSITION_Y)
    go.set_position(v_tile.pos, v_tile.id)
    go.animate(v_tile.id, animate.PROP_POSITION_Y, go.PLAYBACK_ONCE_PINGPONG, posy,
    go.EASING_LINEAR, data.CFG.TILE_HIDE_TIME, 0)
  end
end

function M.neighbors_reaction(self, tile, power, deep)
  deep = deep or 1
  local pow = cfg.MATCH_REACTION_POWERS[power]
  if not pow then
    return
  end
  if pow == 0 then
    M.up_neighbor_reaction(self, tile)
    return
  end
  local w = #level.curr_data.tiles.scheme[1]
  local h = #level.curr_data.tiles.scheme
  local fx, fy, pos, m_item, v_tile
  for x = -deep, deep do
    fx = tile.x + x
    if fx > 0 and fx <= w then
      for y = -deep, deep do
        fy = tile.y + y
        if fy > 0 and fy <= h then
          m_item = level.curr_data.tiles.scheme[fy][fx]
          v_tile = self.tiles[m_item.id]
          if m_item.type ~= cfg.CELL_NO and m_item.id ~= tile.index then
            pos = v_tile.rpos or vmath.vector3(self.tiles[m_item.id].pos)
            pos.x = pos.x + pow * x
            pos.y = pos.y + pow * (-y)
            v_tile.rpos = pos
          end
        end
      end
    end
  end
  local count = #self.tiles
  for i = 1, count do
    local item = self.tiles[i]
    if item.rpos then
      if item.pos then
        go.cancel_animations(item.id, animate.PROP_POSITION_Y)
        go.set_position(item.pos, item.id)
      end
      go.animate(item.id, animate.PROP_POSITION, go.PLAYBACK_ONCE_PINGPONG, item.rpos,
      go.EASING_LINEAR, data.CFG.TILE_HIDE_TIME, 0)
      item.rpos = nil
    end
  end
end

function M.destroy_tile(self, tile)
  msg.post(tile.id, msgs.DISABLE)
  if tile.fx then
    particlefx.stop(tile.fx.fx)
    go.delete(tile.fx.id)
    table.remove(self.tiles_fx, utable.find_key_by_value(self.tiles_fx, tile.fx))
  end
end

function M.hide_animation(self, tiles, callback)
    if tiles then
        hide_tile(self, tiles[1], callback)
        hide_tile(self, tiles[2], callback)
    else
        callback(self)
        callback(self)
    end
end

function M.match_animation(self, tiles, power)
  power = power > 0 and power or 1
  power = power <= #msgs.PATH_MATCH_FX and power or #msgs.PATH_MATCH_FX
  for _, tile in pairs(tiles) do
    factory.create(msgs.PATH_MATCH_FX[power], tile.pos)
  end
end

function M.convey_move(self, tile, data_tile, callback)
  local tile_state_before = tile.enable
  tile.enable = false
  local time = data.CFG.TILE_HIDE_TIME / 2
  go.cancel_animations(tile.id, animate.PROP_POSITION)
  animate:obj_bounce_hide(tile.id,
    function()
      go.set_position(tile.pos, tile.id)
      tile.x = data_tile.x
      tile.y = data_tile.y
      animate:obj_bounce_show(tile.id,
        function()
          tile.enable = tile_state_before
          callback()
        end
      , time, go.EASING_OUTBACK, 0.1)
    end
  , time)
end

function M.wind_fly_tile(self, tile, data_tile, callback)
  local tile_state_before = tile.enable
  tile.enable = false
  animate.obj_fly_to(self, tile.id, tile.pos, data.CFG.WIND_SPEED,
    function()
      tile.enable = tile_state_before
      tile.x = data_tile.x
      tile.y = data_tile.y
      callback()
      end, 0.2 - data_tile.x * 0.01, go.EASING_INCUBIC
    )
  end

  function M.reset_just_updated(self)
    for k, v in pairs(self.tiles) do
      v.just_upd = nil
    end
    stats_hub.reset_just_upd_value()
  end

  function M.show_just_updated(self, callback)
    local has = false
    for k, v in pairs(self.tiles) do
      if v.just_upd then
        has = true
      end
    end
    if has then
      local anim_table = {id = nil}
      local count = 0
      local counter = function()
        count = count - 1
        if count == 0 then
          animate.sprite_hide(self, msgs.PATH_GAME_DARK, 0.4,
            function()
              msg.post(msgs.PATH_GAME_DARK, msgs.DISABLE)
            end,
          nil, nil, cfg.GAME_SHADOW)
          for k, v in pairs(self.tiles) do
            count = count + 1
            go.animate(v.id, msgs.PROP_SCALE, go.PLAYBACK_ONCE_FORWARD, animate.V3_ONE,
              go.EASING_OUTSINE, 0.4, 0, function()
                if v.z_before then
                  go.set_position(v.z_before, v.id)
                  v.z_before = nil
                end
                count = count - 1
                if count == 0 then
                  stats_hub.reset_just_upd_value()
                  callback()
                end
              end
            )
          end
        end
      end

      msg.post(msgs.PATH_GAME_DARK, msgs.ENABLE)
      animate.sprite_show(self, msgs.PATH_GAME_DARK, 0.4, nil, nil, nil, cfg.GAME_SHADOW)

      for k, v in pairs(self.tiles) do
        if v.just_upd then
          has = true
          count = count + 1
          v.z_before = go.get_position(v.id)
          local new = vmath.vector3(v.z_before)
          new.z = 0.95
          go.set_position(new, v.id)
          go.animate(v.id, msgs.PROP_SCALE, go.PLAYBACK_ONCE_FORWARD, cfg.OPEN_EGG_BIG_SCALE_TO,
            go.EASING_OUTSINE, 0.4, 0,
            function()
              go.animate(v.sprite, msgs.PROP_SCALE, go.PLAYBACK_ONCE_FORWARD, animate.V3_ZERO,
                go.EASING_OUTSINE, 0.4, 0.6 + math.random(),
                function()
                  anim_table.id = v.just_upd
                  msg.post(v.sprite, msgs.PLAY_ANIMATION, anim_table)
                  v.just_upd = nil
                  snd.play_snd(snd.data.SND.monster_change)
                  go.animate(v.sprite, msgs.PROP_SCALE, go.PLAYBACK_ONCE_FORWARD, animate.V3_ONE,
                  go.EASING_OUTSINE, 0.4, 0.1, counter)
                end
              )
            end
          )
        else
          go.animate(v.id, msgs.PROP_SCALE, go.PLAYBACK_ONCE_FORWARD, cfg.OPEN_EGG_SMALL_SCALE_TO,
          go.EASING_OUTSINE, 0.4)
        end
      end
    end
    if not has then
      callback()
    end
  end

  function M.shake_tiles(self, cb)
    local count = 0
    local counter = function()
      count = count - 1
      if count == 0 then
        cb(self)
      end
    end
    for k, v in pairs(self.tiles) do
      count = count + 1
      animate.obj_shake(self, v.id, counter, 50, cfg.BEFORE_SHUFFLE_ANIM_TIME)
    end
  end

  return M
