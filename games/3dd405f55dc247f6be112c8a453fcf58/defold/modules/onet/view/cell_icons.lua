local cfg = require "modules.onet.config"
local msgs = require "modules.msgs"
local sizes = require "modules.onet.view.sizes"
local data = require "modules.data"

local M = {}

local PROP_SCALE = hash("scale")
local PROP_EULER = hash("euler")

local index = 0

function M.create(self)
  self.cell_icons = {}
  local temPATH_OBJ
  for i = 1, data.CFG.FIELD_MAX do
    temPATH_OBJ = factory.create(msgs.PATH_CELL_ICON_FACTORY)
    msg.post(temPATH_OBJ, msgs.DISABLE)
    self.cell_icons[i] = {id = temPATH_OBJ}
  end
end

function M.init(self, scheme, is_need_to_hide_blocks)
  M.remove_all(self)
  local V3_ZERO = vmath.vector3(0, 0, 0)
  local cell_params, icon, pos
  index = 0
  local anim_table = {id = nil}
  local row, type, row_size
  local scheme_size = #scheme
  for y = 1, scheme_size do
    row = scheme[y]
    row_size = #row
    for x = 1, row_size do
      type = row[x]
      cell_params = cfg.CELL_ICONS_ROTATIONS[type]
      if cell_params then
        pos = sizes.get_position(x, y, sizes.Z_LAYERS[2])
        index = index + 1
        icon = self.cell_icons[index]
        icon.active = true
        msg.post(icon.id, msgs.ENABLE)
        go.set_position(pos, icon.id)
        go.set(icon.id, PROP_EULER, cell_params.rotate)
        anim_table.id = cell_params.sprite
        msg.post(icon.id, msgs.PLAY_ANIMATION, anim_table)
        if is_need_to_hide_blocks then
          go.set(icon.id, PROP_SCALE, V3_ZERO)
        end
      end
    end
  end
end

function M.remove_all(self)
  for i = 1, index do
    msg.post(self.cell_icons[i].id, msgs.DISABLE)
    self.cell_icons[i].active = false
  end
end

return M
