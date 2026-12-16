local M = {}

M.BALANCE = {}
M.BALANCE.COST = require "custom.balance.export_monsters_cost"
M.BALANCE.POWER = require "custom.balance.export_monsters_power"
M.BALANCE.CONST = require "custom.balance.export_constants"
M.BALANCE.SCORE = require "custom.balance.export_levels"
M.BALANCE.CHESTS = require "custom.balance.export_chests"

M.CFG = require "custom.export_config"

return M
