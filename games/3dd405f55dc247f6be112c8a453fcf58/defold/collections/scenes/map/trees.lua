local M = {}

local data = require "modules.data"
local msgs = require "modules.msgs"
local monarch = require "monarch.monarch"
local get_data = require "modules.save_data.get_data"
local cfg = require "modules.onet.config"
local ui_animate = require "modules.ui.ui_animate"
local snd = require "modules.sounds.snd"

local SCHEME = {
  container = "container",
  back = "back",
  glade = "glade",
  main_tree = "main_tree",
  back_tree_1 = "back_tree_1",
  back_tree_2 = "back_tree_2",
  btn = "btn",
  branches = "branches",
  scale_box = "scale_box",
  main_anim = "main_anim",
  dust = "dust",
  tree_heart_start = "tree_heart_start",
  tree_shine = "tree_shine"
}

local TEMPLATE_NAME = "col_"

function M.on_click_on_tree(self, param)
  local tree = self.trees[param]
  if tree.is_active then
    M.tap_effect_tree(self, param, true)
    monarch.show(msgs.POPUP_MAIN_MENU, nil, {col = param})
  else
    snd.play_snd(snd.data.SND.branches_tap)
    gui.play_spine_anim(tree.branches, hash("branch_tap"), gui.PLAYBACK_ONCE_FORWARD, {},
      function()
        gui.play_spine_anim(tree.branches, hash("branch_idle"), gui.PLAYBACK_LOOP_FORWARD)
      end
    )
  end
end

function M.get_tree_anim_pos(self, num)
  local tree = self.trees[num]
  return gui.get_screen_position(tree.tree_heart_start)
end

function M.play_start_fx(self, num)
  local tree = self.trees[num]
  gui.play_particlefx(tree.tree_heart_start)
end

function M.play_tree_anim(self, num)
  local tree = self.trees[num]
  gui.set_enabled(tree.main_anim.node, true)
  tree.main_anim:play_idle(num)
  gui.play_particlefx(tree.tree_shine)
end

function M.just_open_tree(self, num)
  local tree = self.trees[num]
  gui.play_particlefx(tree.tree_heart_start)
  snd.play_snd(snd.data.SND.tree_revive)
  M.play_tree_anim(self, num)
end

function M.init(self)
  self.trees = {}
  local tree
  local avaliable_col = get_data.last_opened_col()
  for k, _ in ipairs(data.BALANCE.SCORE) do
    if k ~= "ver" and k ~= 0 then
      tree = {}
      for key, value in pairs(SCHEME) do
        tree[key] = gui.get_node(TEMPLATE_NAME..k.."/"..value)
      end
      tree.pos = gui.get_position(tree.container)
      tree.btn = self.ui_factory:new_button(tree.btn, M.on_click_on_tree, k)
      tree.tr1_from_pos = gui.get_position(tree.back_tree_1)
      tree.tr1_to_pos = vmath.vector3(tree.tr1_from_pos)
      tree.tr1_to_pos.x = tree.tr1_to_pos.x + cfg.TREE_MOVE_PIXELS
      tree.tr1_to_pos_1 = vmath.vector3(tree.tr1_from_pos)
      tree.tr1_to_pos_1.x = tree.tr1_to_pos_1.x - cfg.TAP_TREE_MOVE_PIXELS

      tree.tr2_from_pos = gui.get_position(tree.back_tree_2)
      tree.tr2_to_pos = vmath.vector3(tree.tr2_from_pos)
      tree.tr2_to_pos.x = tree.tr2_to_pos.x - cfg.TREE_MOVE_PIXELS
      tree.tr2_to_pos_1 = vmath.vector3(tree.tr2_from_pos)
      tree.tr2_to_pos_1.x = tree.tr2_to_pos_1.x + cfg.TAP_TREE_MOVE_PIXELS
      tree.main_tree = self.ui_factory:new_image(tree.main_tree, nil, "main_tree_"..(k + 1))
      tree.main_anim = self.ui_factory:new_spine_anim(tree.main_anim, cfg.TREE_HEART_AMIMS)
      self.trees[#self.trees + 1] = tree
      gui.set_enabled(tree.main_anim.node, false)

      gui.play_particlefx(tree.dust)

      if k < avaliable_col or get_data.col_reached_lvl(k, 1) then
        M.play_tree_anim(self, k)
      end
    end
  end
end

function M.update_activity(self)
  local avaliable_col = get_data.last_opened_col()
  for k, v in pairs(self.trees) do
    if k > avaliable_col then
      v.is_active = false
    else
      gui.set_enabled(v.branches, false)
      v.is_active = true
    end
  end
end

function M.hide_tree(self, num)
  local tree = self.trees[num]
  gui.animate(tree.back_tree_1, gui.PROP_POSITION, tree.tr1_to_pos, gui.EASING_OUTSINE, cfg.MAP_TREE_MOVE)
  gui.animate(tree.back_tree_2, gui.PROP_POSITION, tree.tr2_to_pos, gui.EASING_OUTSINE, cfg.MAP_TREE_MOVE)
  ui_animate.scale_to(self, tree.scale_box, cfg.MAP_TREE_INACTIVE_SCALE, nil, cfg.MAP_TREE_MOVE)
  ui_animate.color(self, tree.main_tree.node, cfg.DARK_TREE_ON_THE_MAP, nil, cfg.MAP_TREE_MOVE)
  ui_animate.color(self, tree.glade, cfg.DARK_TREE_ON_THE_MAP, nil, cfg.MAP_TREE_MOVE)
end

function M.show_tree(self, num)
  local avaliable_col = get_data.last_opened_col()
  snd.play_snd(snd.data.SND.collection_off)
  if num <= avaliable_col then
    local tree = self.trees[num]
    gui.animate(tree.back_tree_1, gui.PROP_POSITION, tree.tr1_from_pos, gui.EASING_OUTSINE, cfg.MAP_TREE_MOVE)
    gui.animate(tree.back_tree_2, gui.PROP_POSITION, tree.tr2_from_pos, gui.EASING_OUTSINE, cfg.MAP_TREE_MOVE)
    ui_animate.scale_to(self, tree.scale_box, ui_animate.V3_ONE, nil, cfg.MAP_TREE_MOVE)
    ui_animate.color(self, tree.main_tree.node, ui_animate.TINT_SHOW, nil, cfg.MAP_TREE_MOVE)
    ui_animate.color(self, tree.glade, ui_animate.TINT_SHOW, nil, cfg.MAP_TREE_MOVE)
  end
end

function M.tap_effect_tree(self, num, is_show)
  local tree = self.trees[num]
  local scale = is_show and cfg.MAP_TREE_TAP_SCALE or ui_animate.V3_ONE
  ui_animate.scale_to(self, tree.scale_box, scale, nil, cfg.TAP_TREE_MOVE_SPEED)
  local pos = is_show and tree.tr1_to_pos_1 or tree.tr1_from_pos
  gui.animate(tree.back_tree_1, gui.PROP_POSITION, pos, gui.EASING_OUTSINE, cfg.TAP_TREE_MOVE_SPEED)
  pos = is_show and tree.tr2_to_pos_1 or tree.tr2_from_pos
  gui.animate(tree.back_tree_2, gui.PROP_POSITION, pos, gui.EASING_OUTSINE, cfg.TAP_TREE_MOVE_SPEED)
end

return M
