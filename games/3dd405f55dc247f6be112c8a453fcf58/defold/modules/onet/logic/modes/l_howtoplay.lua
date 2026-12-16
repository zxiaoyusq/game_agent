local M = {}
local msgs = require "modules.msgs"
local omsgs = require "modules.onet.omsgs"
local animate = require "modules.animate"
local l_leisure = require "modules.onet.logic.modes.l_leisure"
local data = require "modules.data"
local anl = require "modules.analytics.anl"
local cfg = require "modules.onet.config"
local get_data = require "modules.save_data.get_data"
local monarch = require "monarch.monarch"
local debug_log = require "modules.debug.debug_log"

local PAUSE_BEFORE_SHOW = 0.5

local function cancel_timer(self)
    if self.tutorial.timer then
        timer.cancel(self.tutorial.timer)
        self.tutorial.timer = nil
    end
end

local function show_help(self)
    cancel_timer(self)
    self.tutorial.timer = timer.delay(PAUSE_BEFORE_SHOW, false, function()
        self.tutorial.timer = nil
        msg.post(msgs.PATH_GAME_LOGIC, omsgs.HINT, {ignore = true})
    end)
end

local function show_finger(self, tile)
    if not self.tutorial.hand_tile or self.tutorial.hand_tile.tile ~= tile then
        self.tutorial.hand_tile = {pos = go.get_world_position(tile), world = true, tile = tile}
        msg.post(msgs.PATH_TUTOR_FINGER, msgs.C_SHOW, self.tutorial.hand_tile)
    end
end

local function complete_tutorial(self)
    if self.tutorial.moves_counter >= data.BALANCE.CONST.hints_count_in_tutor then
        msg.post(self.tutorial.help_gui, msgs.C_HIDE)
        msg.post(msgs.PATH_TUTOR_FINGER, msgs.C_HIDE)
        self.tutorial.is_tutorial_active = false
        self.tutorial.first_tile = nil
        self.tutorial.second_tile = nil
        self.tutorial.hand_tile = nil
    end
end

local function update_finger(self, clicked_tile)
    if self.tutorial.is_tutorial_active then
        if self.tutorial.first_tile == clicked_tile.id then
            show_finger(self, self.tutorial.second_tile)
        else
            show_finger(self, self.tutorial.first_tile)
        end
    end
end

local function show_hint(self, clicked_tiles)
    if self.tutorial.is_tutorial_active then
        self.tutorial.first_tile = self.tiles[clicked_tiles[1].id].id
        self.tutorial.second_tile = self.tiles[clicked_tiles[2].id].id
        show_finger(self, self.tutorial.first_tile)
        local tutor_tiles_type = clicked_tiles[1].type
        if tutor_tiles_type then
            msg.post(self.tutorial.help_gui, msgs.C_SHOW, {
                num = self.tutorial.moves_counter + 1,
                type = cfg.get_icon_name(tutor_tiles_type.col, tutor_tiles_type.num, tutor_tiles_type.lvl)
            })
        end
    end
end

function M.init(self)
    self.tutorial = {}
    self.tutorial.moves_counter = 0
    self.tutorial.is_tutorial_active = true
    self.tutorial.first_tile = nil
    self.tutorial.second_tile = nil
    self.tutorial.hand_tile = nil
    l_leisure.init(self)
    self.tutorial.help_gui = collectionfactory.create(msgs.PATH_GAME_TUTOR_HELP_FACTORY)
    self.tutorial.help_gui = self.tutorial.help_gui[hash("/menu")]
end

function M.move_handler(self, message_id, response)
    if response.command == omsgs.HINT then
        show_hint(self, response.clicked_tiles)
    elseif response.command == omsgs.DRAW_LINE then
        complete_tutorial(self)
    elseif response.command == omsgs.ADD_FRAME_TO_TILE then
        update_finger(self, response.clicked_tiles[1])
    end
end

function M.match2tiles(self, response)
    self.tutorial.moves_counter = self.tutorial.moves_counter + 1
    cancel_timer(self)
    if self.tutorial.is_tutorial_active then
        show_help(self)
    else
        self.tutorial.timer = timer.delay(data.BALANCE.CONST.time_before_help_in_tutor - PAUSE_BEFORE_SHOW, false, show_help)
    end
    l_leisure.match2tiles(self, response)
    if not get_data.get_tutorial_step_value(cfg.TUTOR_FIRST_LEVEL) then
        anl.post(anl.E.TUTOR, {step = cfg.TUTOR_FIRST_LEVEL, sub_step = self.tutorial.moves_counter})
        if response.clicked_tiles then
            debug_log.add_breadcrumb("log", "how to play: " .. tostring(self.tutorial.moves_counter) .. 
            "; x_1: " .. tostring(response.clicked_tiles[1].x) ..
            " y_1: " .. tostring(response.clicked_tiles[1].y) ..
            "; x_2: " .. tostring(response.clicked_tiles[2].x) ..
            " y_2: " .. tostring(response.clicked_tiles[2].y))
        end
    end
end

function M.end_game(self)
    if self.tutorial.timer then
        timer.cancel(self.tutorial.timer)
    end
end

function M.get_win_popup(self)
    return {next = msgs.POPUP_TUTORIAL}
end

function M.on_message(self, message_id, message, sender)
    if message_id == msgs.POPUP_START then
        show_help(self)
        msg.post(self.tutorial.help_gui, msgs.POPUP_START)
    elseif message.transition == monarch.TRANSITION.SHOW_OUT then
        msg.post(msgs.PATH_TUTOR_FINGER, msgs.C_HIDE)
    elseif message.transition == monarch.TRANSITION.SHOW_IN then
        if self.tutorial.hand_tile then
            msg.post(msgs.PATH_TUTOR_FINGER, msgs.C_SHOW, self.tutorial.hand_tile)
        end
    end
end

return M
