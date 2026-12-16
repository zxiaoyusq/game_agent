local cfg = require "modules.onet.config"
local msgs = require "modules.msgs"
local sizes = require "modules.onet.view.sizes"
local data = require "modules.data"

local M = {}

local PROP_SCALE = hash("scale")

local index = 0

function M.create(self)
  self.blocks = {}
  local temPATH_OBJ
  for i = 1, data.CFG.FIELD_MAX / 2 do
    temPATH_OBJ = factory.create(msgs.PATH_GAME_LINE_FACTORY)
    msg.post(temPATH_OBJ, msgs.DISABLE)
    self.blocks[i] = {id = temPATH_OBJ}
  end
end

function M.init(self, scheme, is_need_to_hide_blocks)
  local V3_ZERO = vmath.vector3(0, 0, 0)
  local pos, block
  index = 0
  local anim_table = {id = nil}
  local row, type, row_size
  local scheme_size = #scheme
  for y = 1, scheme_size do
    row = scheme[y]
    row_size = #row
    for x = 1, row_size do
      type = row[x]
      if type == cfg.CELL_NO then
        index = index + 1
        pos = sizes.get_position(x, y, sizes.Z_LAYERS[4])
        local name
        if self.lvl_mode == cfg.MODE_HOW_TO_PLAY then
          name = hash("alpha")
        else
          name = cfg.TILE_SPRITES[cfg.CELL_TYPES][cfg.CELL_NO][0]
        end
        block = self.blocks[index]
        msg.post(block.id, msgs.ENABLE)
        go.set_position(pos, block.id)
        anim_table.id = name
        msg.post(block.id, msgs.PLAY_ANIMATION, anim_table)
        if is_need_to_hide_blocks then
          go.set(block.id, PROP_SCALE, V3_ZERO)
        end
      end
    end
  end
end

function M.remove_blocks(self)
  for i = 1, index do
    msg.post(self.blocks[i].id, msgs.DISABLE)
  end
end

return M
