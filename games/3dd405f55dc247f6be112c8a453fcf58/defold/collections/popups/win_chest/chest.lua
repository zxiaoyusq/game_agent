local M = {}
local user_data = require "modules.save_data.user_data"
local monarch = require "monarch.monarch"
local msgs = require "modules.msgs"
local transactions = require "modules.transactions"
local utable = require "modules.utils.utable"
local data = require "modules.data"
local save = require "modules.save_data.save"
local ui_animate = require "modules.ui.ui_animate"
local flow = require "ludobits.m.flow"
local cfg = require "modules.onet.config"
local chest_prizes = require "collections.popups.win_chest.chest_prizes"
local get_data = require "modules.save_data.get_data"
local game_transitions = require "modules.game_transitions"
local snd = require "modules.sounds.snd"
local anl = require "modules.analytics.anl"
local cards = require "collections.scenes.main_menu.cards"

local wallet = user_data.wallet

function M.hide_collect_button(self)
    self.btn_collect.disabled = true
    ui_animate.alpha(self, self.btn_collect.node, 0)
end

function M.on_btn_collect(self)
    self.btn_collect.disabled = true
    M.update_ui(self)
    if M.is_in_game(self) then
        msg.post(msgs.PATH_GAME_LOGIC, msgs.SCREEN_MAP, {with_prize = true})
    else
        if self.is_chest_open_state then
            msg.post(".", msgs.C_CLOSE)
        elseif not self.is_chest_closing then
            monarch.back()
        else
            M.hide_collect_button(self)
        end
    end
    for k, v in pairs(self.prize_cards_col) do
        if not v.btn.disabled then
            chest_prizes.take_card(self, v)
        end
    end
    msg.post(msg.url(), msgs.C_TAKE_CARD)
end

function M.track_chest_anl(self, is_drop)
    anl.post(anl.E.CHEST_GAME, {keys = self.key_count, action = is_drop and anl.E.P.chest_drop or anl.E.P.chest_open})
end

function M.is_in_game(self)
    return self.ex_data.chest == 0
end

function M.show_finger(self, pos)
    if self.no_need_finger then
        return
    end
    if not self.show_finger then
        self.show_finger = true
        msg.post(msgs.PATH_TUTOR_FINGER, msgs.C_SHOW, {pos = pos})
    end
end

function M.hide_finger(self, no_need)
    if self.show_finger then
        self.show_finger = false
        msg.post(msgs.PATH_TUTOR_FINGER, msgs.C_HIDE)
    end
    self.no_need_finger = no_need or self.no_need_finger
end

function M.update_ui(self)
    if M.is_in_game(self) then
        msg.post(msgs.PATH_MONEY_BAR, msgs.C_UPDATE_WALLET)
    else
        msg.post(msgs.PATH_MAIN_MENU_UI, msgs.C_UPDATE_WALLET)
        msg.post(msgs.PATH_MAIN_MENU_UI, msgs.C_UPDATE_COLLECTION)
    end
end

function M.send_msg_to_bar(self, message, props)
    props = props or {}
    if M.is_in_game(self) then
        msg.post(msgs.PATH_MONEY_BAR, message, props)
    else
        msg.post(msgs.PATH_MONEY_BAR, message, props)
    end
end

---Add a prize again to the wallet
---@param self table
function M.add_prize(self, callback)
    transactions.add_prize(self.chest.type, self.chest_data.prizes_data, function()
        chest_prizes.double_prize(self, callback)
    end)
end

function M.open_chest(self)
    self.btn_gems.disabled = true
    M.hide_finger(self, true)
    gui.set_enabled(self.btn_next.node, false)
    gui.set_enabled(self.btn_gems.node, false)
    gui.set_enabled(self.btn_get_keys_1.node, false)
    gui.set_enabled(self.btn_get_keys_2.node, false)
    flow.start(function()
        gui.play_particlefx(self.n_chest_opened)
        gui.set_enabled(self.n_cards_container, true)
        gui.set_color(self.n_bkg_dark, ui_animate.TINT_HIDE)
        ui_animate.alpha(self, self.n_bkg_dark, 1, function()
            gui.set_enabled(self.n_sub_container, false)
            gui.set_layer(self.n_bkg_dark, hash("back_img"))
        end)

        flow.until_callback(function(cb)
            local saved_data = {
                coins = wallet.coins,
                gems = wallet.gems,
                keys = wallet.keys
            }
            transactions.take_chest_prizes(self.chest.type, function(prizes)
                self.chest_data.prizes_data = prizes
                self.chest.locks = self.chest.locks - 1
                self.ui_chest:play_active(0, nil, -1)
                chest_prizes.create_cards(self, self.chest_data.prizes, prizes, nil, saved_data)
                cb()
            end, self.ex_data.chest)
        end)

        gui.stop_particlefx(self.fx_chest_beams)
        flow.delay(cfg.LENGHT_OF_OPEN_CHEST_ANIMATION)
        flow.until_callback(function(cb)
            if self.on_chest_open then
                self.on_chest_open(self)
            end
            chest_prizes.show_cards(self, cb)
        end)

        game_transitions.fast_hide(self)
        self.btn_collect.disabled = false
        gui.set_enabled(self.btn_collect.node, true)
        gui.set_color(self.btn_collect.node, ui_animate.TINT_HIDE)
        ui_animate.alpha(self, self.btn_collect.node, 1, nil, nil, 0.5)
    end)
    snd.play_snd(snd.data.SND.chest_open)
    M.track_chest_anl(self, false)
end

local function show_minus_key_anim(self)
    gui.set_position(self.key_anim.node, self.key_anim.pos_from)
    gui.set_enabled(self.key_anim.node, true)
    ui_animate.fly_to(self, self.key_anim.node, self.key_anim.pos_to, cfg.CHEST_FLY_MINUS_KEY_SPEED, function()
        gui.set_enabled(self.key_anim.node, false)
    end)
end

local function show_soft_tutor(self)
    flow.start(function()
        if self.chest.locks == 0 then
            flow.delay(cfg.PAUSE_BEFORE_SHOW_FINGER_IF_CAN_OPEN_CHEST)
            if self.chest.locks == 0 then
                M.show_finger(self, gui.get_screen_position(self.ui_chest.node))
            end
        else
            flow.delay(cfg.PAUSE_BEFORE_SHOW_FINGER_IF_HAVE_KEYS)
            if wallet.keys > 0 and self.chest.locks == 0 then
                M.show_finger(self, gui.get_screen_position(self.ui_chest.node))
            end
        end
    end)
end

local function play_particle_for_lock(self, num)
    local pos_from = gui.get_position(self.ui_chest.node)
    local pos_key_to = vmath.vector3(pos_from)
    local lock_pos = gui.get_position(gui.get_spine_bone(self.ui_chest.node, "lock_" .. num))
    pos_key_to = pos_key_to + lock_pos
    pos_key_to.y = pos_key_to.y + gui.get_size(self.fly_key).y
    gui.set_position(self.fx_lock_open, pos_key_to)
    gui.play_particlefx(self.fx_lock_open)
end

function M.change_tap_text(self, key)
    gui.set_enabled(self.txt_tap.node, false)
    self.txt_tap.lang_key = key
    self.ui_factory:translate()
    timer.delay(0.1, false, function()
        gui.set_enabled(self.txt_tap.node, true)
    end)
end

function M.on_btn_chest(self)
    if not self.ui_chest.is_play_now then

        M.hide_finger(self)
        if not get_data.get_tutorial_step_value(cfg.TUTOR_OPEN_CHEST) then
            show_soft_tutor(self)
        end

        if self.chest.locks > 0 then
            local anim = self.chest.locks
            transactions.use_key(self.ex_data.chest, false, function(success)
                ui_animate.bounce(self, self.ui_chest.node, 0.9, nil, 0.2, gui.EASING_INSINE)
                if success then
                    show_minus_key_anim(self)
                    M.update_ui(self)
                    self.ui_chest:play_active(anim, nil, self.chest.locks)
                    play_particle_for_lock(self, self.chest.locks + 1)
                    snd.play_snd(snd.data.SND.chest_lock)
                    if self.chest.locks == 0 then
                        M.change_tap_text(self, "txt_tap_open")
                    end
                else
                    M.send_msg_to_bar(self, msgs.C_ATTENTION_TO_KEY)
                    snd.play_snd(snd.data.SND.chest_no_key)
                end
            end)
        elseif self.chest.locks == 0 then
            M.open_chest(self)
        end
    end
end

local function init_key_anim(self)
    self.key_anim = {}
    self.key_anim.node = gui.get_node("key_anim")
    self.key_anim.pos_from = gui.get_position(self.key_anim.node)
    self.key_anim.pos_to = gui.get_position(self.key_anim.node)
    self.key_anim.pos_to.y = self.key_anim.pos_to.y + 150
    gui.set_enabled(self.key_anim.node, false)
end

function M.init(self, ex_data, on_chest_open)
    self.on_chest_open = on_chest_open
    self.ui_factory:new_text_field("txt_btn_collect")
    self.n_chest_opened = gui.get_node("chest_opened")
    self.ui_chest = self.ui_factory:new_spine_anim("chest", cfg.CHEST_IDLE_ANIMS, cfg.CHEST_ACTIVE_ANIMS)
    gui.set_enabled(self.ui_chest.node, false)
    self.n_cards_container = gui.get_node("cards_container")
    self.n_bkg_dark = gui.get_node("bkg_dark")
    gui.set_enabled(self.n_cards_container, false)

    self.btn_collect = self.ui_factory:new_button("btn_collect", M.on_btn_collect)
    self.btn_collect.disabled = true
    gui.set_enabled(self.btn_collect.node, false)

    init_key_anim(self)
    self.ex_data = ex_data or monarch.data(msgs.POPUP_WIN_CHEST)
    self.is_key = self.ex_data and self.ex_data.is_key or false
    -- create new chest
    if M.is_in_game(self) then
        self.chest = {}
        transactions.get_chest(function(new_chest_name)
            self.chest.type = new_chest_name
            self.chest_data = utable.find_element_by_value_in_field(data.BALANCE.CHESTS, "name", self.chest.type)
            self.chest.locks = self.chest_data.locks
            if self.is_key then
                self.chest.locks = self.chest.locks - 1
            end
            wallet.chest_slots[0] = self.chest
            save.wallet()
        end)
    else
        self.chest = wallet.chest_slots[self.ex_data.chest]
        if not self.chest then
            self.chest = {}
            self.chest.type = self.ex_data.chest
        end
        self.chest_data = utable.find_element_by_value_in_field(data.BALANCE.CHESTS, "name", self.chest.type)
    end
end

local function tutorial_activate(self)
    if not get_data.get_tutorial_step_value(cfg.TUTOR_OPEN_CHEST) then
        gui.set_enabled(self.btn_next.node, false)
        gui.set_enabled(self.btn_gems.node, false)
        gui.set_enabled(self.btn_get_keys_1.node, false)
        gui.set_enabled(self.btn_get_keys_2.node, false)
        flow.start(function()
            if self.ex_data.chest ~= 0 then
                flow.until_message(monarch.TRANSITION.DONE)
            else
                msg.post(msgs.PATH_GAME_UI_TOP_BAR, monarch.TRANSITION.SHOW_IN)
                flow.until_message(monarch.TRANSITION.DONE)
                msg.post(msgs.PATH_MONEY_BAR, monarch.TRANSITION.SHOW_IN)
                self.btn_chest.disabled = false
            end
            M.show_finger(self, gui.get_screen_position(self.ui_chest.node))
            flow.until_message(msgs.C_HIDED_FINGER)
            if self.chest.locks == 2 then
                flow.delay(cfg.TUTOR_WAIT_BEFORE_SHOW_FINGER_STEP_OPEN_CHEST)
                if self.chest.locks == 2 then
                    M.show_finger(self, gui.get_screen_position(self.ui_chest.node))
                    flow.until_message(msgs.C_HIDED_FINGER)
                end
            end
            if self.chest.locks == 1 then
                flow.delay(cfg.TUTOR_WAIT_BEFORE_SHOW_FINGER_STEP_OPEN_CHEST)
                if self.chest.locks == 1 then
                    M.show_finger(self, gui.get_screen_position(self.ui_chest.node))
                    flow.until_message(msgs.C_HIDED_FINGER)
                end
            end
            if self.chest.locks == 0 then
                flow.delay(cfg.TUTOR_WAIT_BEFORE_SHOW_FINGER_STEP_OPEN_CHEST)
                if self.chest.locks == 0 then
                    M.show_finger(self, gui.get_screen_position(self.ui_chest.node))
                    flow.until_message(msgs.C_HIDED_FINGER)
                end
            end
        end)
        return true
    end
end

function M.hide_chest_in_menu(self, callback)
    gui.stop_particlefx(self.n_chest_opened)
    M.hide_collect_button(self)

    local hide_time = 0.5
    local delay_time = 1.0
    local easing = gui.EASING_LINEAR

    ui_animate.alpha(self, self.n_bkg_dark, 0, function()
    end, hide_time, delay_time, easing)

    ui_animate.alpha(self, self.ui_chest.node, 0, function()
        gui.set_enabled(self.ui_chest.node, false)
        gui.set_enabled(self.n_cards_container, false)
        -- gui.set_enabled(self.n_chest_1, true)

        gui.set_color(self.n_bkg_dark, ui_animate.TINT_SHOW)

        -- self.btn_play.disabled = false
        -- self.btn_gems.disabled = false
        -- self.ui_btn_close.disabled = false
        -- self.ui_btn_chest.disabled = false
        -- if self.ui_btn_claim then
        --   self.ui_btn_claim.disabled = false
        -- end
        if callback then
            callback()
        end
    end, hide_time, delay_time, easing)

end

function M.show_chest_in_menu(self)
    msg.post(msgs.PATH_MONEY_BAR, msgs.C_BLOCK_AUTO_WALLET)
    self.btn_play.disabled = true
    self.btn_gems.disabled = true
    self.ui_btn_close.disabled = true
    self.ui_btn_chest.disabled = true
    if self.ui_btn_claim then
        self.ui_btn_claim.disabled = true
    end

    gui.set_enabled(self.n_chest_1, false)

    self.is_chest_open_state = true
    gui.set_enabled(self.ui_chest.node, true)
    self.ui_chest:set_scene(cfg.CHEST_SPINE_SCENE[self.chest_data.name])
    self.ui_chest:play_idle(0)
    msg.post(msgs.PATH_MONEY_BAR, msgs.C_HIDE, {btn = "settings"})
    gui.set_enabled(self.ui_chest.node, false)
    chest_prizes.hide_template(self)
    flow.start(function()
        local pos_from = gui.get_position(self.ui_chest.node)
        gui.set_position(self.ui_chest.node, self.fly_from_pos)
        flow.until_callback(function(cb)
            gui.set_enabled(self.n_cards_container, true)
            gui.set_color(self.n_bkg_dark, ui_animate.TINT_HIDE)
            ui_animate.alpha(self, self.n_bkg_dark, 1, function()
            end)
            gui.set_enabled(self.ui_chest.node, true)
            ui_animate.fly_to(self, self.ui_chest.node, pos_from, 10, function()
                cb()
                snd.play_snd(snd.data.SND.chest_down)
            end, 0, gui.EASING_OUTSINE)
        end)

        self.ui_chest:play_active(0, nil, -1)
        snd.play_snd(snd.data.SND.chest_open)

        gui.play_particlefx(self.n_chest_opened)
        flow.until_callback(function(cb)
            local saved_data = {
                coins = wallet.coins,
                gems = wallet.gems,
                keys = wallet.keys
            }
            transactions.take_chest_prizes(self.chest.type, function(prizes)
                chest_prizes.create_cards(self, self.chest_data.prizes, prizes, nil, saved_data)
                cb()
            end, self.ex_data.chest)
        end)

        flow.delay(cfg.LENGHT_OF_OPEN_CHEST_ANIMATION)
        flow.until_callback(function(cb)
            chest_prizes.show_cards(self, cb)
        end)

        self.btn_collect.disabled = false
        gui.set_enabled(self.btn_collect.node, true)
        gui.set_color(self.btn_collect.node, ui_animate.TINT_HIDE)
        ui_animate.alpha(self, self.btn_collect.node, 1, nil, nil, 0.5)

    end)
end

function M.show_chest(self)
    local idle_anim = self.is_key and self.chest_data.locks or self.chest.locks
    gui.set_enabled(self.ui_chest.node, true)
    self.ui_chest:set_scene(cfg.CHEST_SPINE_SCENE[self.chest_data.locks])
    self.ui_chest:play_idle(idle_anim)

    self.fly_key = gui.get_node("fly_key")
    gui.set_enabled(self.fly_key, false)
    if M.is_in_game(self) then
        self.btn_gems.disabled = true
        self.btn_next:deactivate(false)
        self.btn_get_keys_1:deactivate(false)
        self.btn_get_keys_2:deactivate(false)
        self.btn_open:deactivate(false)
        gui.set_enabled(self.txt_tap.node, false)
        self.btn_chest.disabled = true
        msg.post(msgs.PATH_MONEY_BAR, msgs.C_HIDE, {btn = "settings"})
        gui.set_scale(self.ui_chest.node, vmath.vector3(0.2, 0.2, 0))
        gui.set_enabled(self.ui_chest.node, false)
        flow.start(function()
            flow.until_message(monarch.TRANSITION.DONE)
            msg.post(msgs.PATH_GAME_UI, msgs.POPUP_WIN_CHEST)
            M.update_ui(self)
            flow.until_message(msgs.C_SHOW)
            msg.post(msgs.PATH_GAME_UI, msgs.POPUP_WIN_CHEST, {no_need_coords = true, hide_gems = true})
            flow.until_message(msgs.C_SHOW)
            msg.post(msgs.PATH_GAME_UI, msgs.POPUP_WIN_CHEST, {no_need_coords = true, hide_chest = true})
            flow.until_message(msgs.C_SHOW)
            local pos_from = gui.get_position(self.ui_chest.node)
            local pos_key_to = vmath.vector3(pos_from)
            gui.set_position(self.ui_chest.node, self.fly_from_pos)
            flow.until_callback(function(cb)
                gui.set_enabled(self.ui_chest.node, true)
                ui_animate.bounce(self, self.ui_chest.node, vmath.vector3(1, 1, 0), nil, 0.5, gui.EASING_LINEAR, gui.PLAYBACK_ONCE_FORWARD, 0)
                ui_animate.fly_to(self, self.ui_chest.node, pos_from, 10, function()
                    cb()
                    gui.play_particlefx(gui.get_node("chest_landing"))
                    gui.play_particlefx(self.fx_chest_beams)
                    snd.play_snd(snd.data.SND.chest_down)
                end, 0, gui.EASING_INCIRC)
            end)
            if self.is_key then
                local lock_pos = gui.get_position(gui.get_spine_bone(self.ui_chest.node, "lock_" .. (self.chest.locks + 1)))
                pos_key_to = pos_key_to + lock_pos
                flow.delay(data.CFG.SCR_TRANSITION_TIME)
                msg.post(msgs.PATH_GAME_UI, msgs.POPUP_WIN_CHEST, {no_need_coords = true, hide_key = true})
                gui.set_position(self.fly_key, self.fly_key_from_pos)
                flow.until_callback(function(cb)
                    self.btn_open:activate(true)
                    gui.set_enabled(self.fly_key, true)
                    ui_animate.fly_to(self, self.fly_key, pos_key_to, 10, cb, 0, gui.EASING_INOUTSINE)
                    ui_animate.bounce(self, self.fly_key, vmath.vector3(1.5, 1.5, 0), nil, 0.4)
                end)
                play_particle_for_lock(self, self.chest.locks + 1)
                gui.set_enabled(self.fly_key, false)
                self.ui_chest:play_active(self.chest.locks + 1, nil, self.chest.locks)
                snd.play_snd(snd.data.SND.chest_lock)
            else
                self.btn_open:activate(true)
            end
            flow.until_callback(function(cb)
                gui.set_enabled(self.txt_tap.node, true)
                local color = gui.get_color(self.txt_tap.node)
                color.w = 0
                gui.set_color(self.txt_tap.node, color)
                color.w = 1
                ui_animate.color(self, self.txt_tap.node, color, cb)
            end)
            if not tutorial_activate(self) then
                flow.until_callback(function(cb)
                    local count = 0
                    self.callback_after_anims = function()
                        count = count + 1
                        if count == 1 then
                            cb()
                        end
                    end
                    -- self.btn_get_keys_1:activate(true, self.callback_after_anims)
                    self.btn_get_keys_2:activate(true, self.callback_after_anims)
                end)

                msg.post(msgs.PATH_GAME_UI_TOP_BAR, monarch.TRANSITION.SHOW_IN)
                flow.until_message(monarch.TRANSITION.DONE)
                msg.post(msgs.PATH_MONEY_BAR, monarch.TRANSITION.SHOW_IN)
                self.btn_gems.disabled = false
                self.btn_chest.disabled = false
                self.btn_next:activate(true, self.callback_after_anims)
                show_soft_tutor(self)
            end
        end)
    else
        if not tutorial_activate(self) then
            show_soft_tutor(self)
        end
    end
end

return M
