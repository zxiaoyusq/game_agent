local M = {}

local cfg = require "modules.onet.config"
local user_data = require "modules.save_data.user_data"
local ui_animate = require "modules.ui.ui_animate"
local snd = require "modules.sounds.snd"
local msgs = require "modules.msgs"
local data = require "modules.data"

local collection = user_data.collection

local SCHEME = {
    GEMS = hash("prize/gems"),
    TXT_GEMS = hash("prize/txt_gems"),
    GOLD = hash("prize/gold"),
    TXT_GOLD = hash("prize/txt_gold"),
    MONSTER = hash("prize/monster"),
    KEY = hash("prize/key"),
    TXT_KEY = hash("prize/txt_key"),
    BOOSTER = hash("prize/booster"),
    TXT_BOOSTER = hash("prize/txt_booster"),
    BOOSTER_ICON = hash("prize/booster_icon"),
    CARD = hash("prize/card"),
    BODY = hash("prize/card_body"),
    BACK_FX = hash("prize/back_fx"),
    QUE = hash("prize/question_mark"),
    TAKE_CARD = hash("prize/win_card_take")
}

M.CUSTOM_LAYERS = {
    MONSTER = hash("top_icon"),
    CARD = hash("top_bkg"),
    BODY = hash("top_bkg"),
    BACK_FX = hash("top_fx"),
    QUE = hash("top_txt")
}

---------------------

local creators = {}

function creators.cards(self, value, prize)
    gui.set_enabled(prize[SCHEME.MONSTER], true)
    local lvl = collection[value.col][value.num].lvl
    local img = self.ui_factory:new_image(prize[SCHEME.MONSTER], nil, cfg.get_icon_name(value.col, value.num, lvl + 1))
    if lvl == 0 then
        img:set_color(cfg.BLACK_ICON)
        gui.set_enabled(prize[SCHEME.QUE], true)
    end
end

function creators.keys(self, value, prize)
    gui.set_enabled(prize[SCHEME.KEY], true)
    gui.set_enabled(prize[SCHEME.TXT_KEY], true)
    prize.text = self.ui_factory:new_text_field(prize[SCHEME.TXT_KEY], value)
end

function creators.coins(self, value, prize)
    gui.set_enabled(prize[SCHEME.GOLD], true)
    gui.set_enabled(prize[SCHEME.TXT_GOLD], true)
    prize.text = self.ui_factory:new_text_field(prize[SCHEME.TXT_GOLD], value)
end

function creators.hints(self, value, prize)
    gui.set_enabled(prize[SCHEME.BOOSTER], true)
    gui.set_enabled(prize[SCHEME.TXT_BOOSTER], true)
    gui.set_enabled(prize[SCHEME.BOOSTER_ICON], true)
    self.ui_factory:new_image(prize[SCHEME.BOOSTER_ICON], nil, "booster_1")
    prize.text = self.ui_factory:new_text_field(prize[SCHEME.TXT_BOOSTER], value)
end

function creators.rockets(self, value, prize)
    gui.set_enabled(prize[SCHEME.BOOSTER], true)
    gui.set_enabled(prize[SCHEME.TXT_BOOSTER], true)
    gui.set_enabled(prize[SCHEME.BOOSTER_ICON], true)
    self.ui_factory:new_image(prize[SCHEME.BOOSTER_ICON], nil, "booster_2")
    prize.text = self.ui_factory:new_text_field(prize[SCHEME.TXT_BOOSTER], value)
end

function creators.gems(self, value, prize)
    gui.set_enabled(prize[SCHEME.GEMS], true)
    gui.set_enabled(prize[SCHEME.TXT_GEMS], true)
    prize.text = self.ui_factory:new_text_field(prize[SCHEME.TXT_GEMS], value)
end

---------------------

function M.get_top(self)
    return self.prize_cards_col[1][SCHEME.CARD]
end

function M.take_card(self, card)
    gui.set_enabled(card[SCHEME.TAKE_CARD], true)
    gui.play_particlefx(card[SCHEME.TAKE_CARD])
    snd.play_snd(snd.data.SND.chest_card_take)
    ui_animate.alpha(self, card[SCHEME.BODY], 0, function()
        gui.stop_particlefx(card[SCHEME.BACK_FX])
    end)
end

local function card_click(self, card)
    card.btn.disabled = true
    M.take_card(self, card)
    msg.post(msg.url(), msgs.C_TAKE_CARD)
    if not self.count_of_took_cards then
        self.count_of_took_cards = 1
    else
        self.count_of_took_cards = self.count_of_took_cards + 1
    end
    if self.old_values and self.old_values[card.prize_type] then
        self.old_values[card.prize_type] = self.old_values[card.prize_type] + card.value
        msg.post(msgs.PATH_MONEY_BAR, msgs.C_UPDATE_WALLET, {type = card.prize_type, count = self.old_values[card.prize_type]}) 
    end
    if self.count_of_took_cards == #self.prize_cards_col then
        msg.post(msgs.PATH_MONEY_BAR, msgs.C_UNBLOCK_AUTO_WALLET)
        msg.post(msg.url(), msgs.C_CLOSE)
    end
end

local function create(self, prize_type, value, card)
    for k, v in pairs(card) do
        gui.set_enabled(v, false)
    end
    card.prize_type = prize_type
    card.value = value
    card.btn = self.ui_factory:new_button(card[SCHEME.CARD], card_click, card)
    gui.set_enabled(card.btn.node, false)
    gui.set_enabled(card[SCHEME.CARD], false)
    gui.set_enabled(card[SCHEME.BODY], true)
    gui.set_enabled(card[SCHEME.BACK_FX], true)
    creators[prize_type](self, value, card)
end

local function sort_cards(chest_count, cards_col)
    local new_col = {}
    for i, v in pairs(data.BALANCE.CONST.prizes_order) do
        for k, val in pairs(cards_col) do
            if val.prize_type == v then
                new_col[#new_col + 1] = val
            end
        end
    end
    cards_col = new_col
    local size = gui.get_size(cards_col[1][SCHEME.CARD])
    local start_pos = (chest_count % 2) == 0 and -(size.x + cfg.FREE_SPACE_BETWEEN_CARDS_WIN_CHEST_POPUP) / 2 or 0
    local count = (chest_count % 2) == 0 and chest_count - 2 or chest_count
    start_pos = start_pos - (math.floor(count / 2) * (size.x + cfg.FREE_SPACE_BETWEEN_CARDS_WIN_CHEST_POPUP / 2))
    local pos = gui.get_position(cards_col[1][SCHEME.CARD])
    for i = 1, chest_count do
        pos.x = start_pos + ((size.x + cfg.FREE_SPACE_BETWEEN_CARDS_WIN_CHEST_POPUP / 2) * (i - 1))
        gui.set_position(cards_col[i][SCHEME.CARD], pos)
        cards_col[i].start_pos = vmath.vector3(pos)
    end
    return cards_col
end

function M.hide_template(self)
    gui.set_enabled(gui.get_node("prize/card"), false)
end

function M.create_cards(self, chest_count, prizes, layers, saved_data)
    local template = gui.get_node("prize/card")
    gui.set_enabled(template, false)
    local cards_col = {}
    for i = 1, chest_count do
        cards_col[i] = gui.clone_tree(template)
    end
    local count = 1
    for k, v in pairs(prizes) do
        for _, c in pairs(v) do
            create(self, k, c, cards_col[count])
            count = count + 1
        end
    end
    self.prize_cards_col = sort_cards(chest_count, cards_col)
    self.old_values = saved_data
    if layers then
        local node
        for i, card in pairs(cards_col) do
            for k, v in pairs(layers) do
                node = card[SCHEME[k]]
                gui.set_layer(node, v)
            end
        end
    end
end

function M.show_cards(self, cb)
    local count = #self.prize_cards_col * 3
    local counter = function()
        count = count - 1
        if count == 0 then
            cb()
        end
    end
    local node, pos, delay
    for k, v in pairs(self.prize_cards_col) do
        node = v[SCHEME.CARD]
        gui.set_enabled(v.btn.node, false)
        gui.set_enabled(node, true)
        gui.set_color(node, ui_animate.TINT_HIDE)
        gui.set_scale(node, vmath.vector3(0.6, 0.6, 0.6))
        pos = vmath.vector3(v.start_pos)
        pos.y = pos.y + 90
        gui.set_position(node, pos)
        delay = (k - 1) * 0.5
        timer.delay(delay, false, function()
            snd.play_snd(snd.data.SND.chest_card)
        end)
        ui_animate.scale_to(self, node, vmath.vector3(1, 1, 1), counter, nil, delay)
        ui_animate.alpha(self, node, 1, function()
            gui.set_enabled(v.btn.node, true)
            snd.play_snd(snd.data.SND.chest_card)
            gui.play_particlefx(v[SCHEME.BACK_FX])
            counter()
        end, nil, delay)
        ui_animate.fly_by_y(self, node, v.start_pos.y, nil, counter, delay)
    end
end

---Create copies of all prizes
---@param self table
---@param callback function
function M.double_prize(self, callback)
    local speed = 4 -- relative value
    local delay = 0.5 -- in seconds
    if self.prize_cards_col then
        local template = gui.get_node("prize/card")
        local new_prizes = {}
        local new_card, card_node, new_card_node, position
        for key, card in pairs(self.prize_cards_col) do
            new_card = gui.clone_tree(template)
            create(self, card.prize_type, card.value, new_card)
            table.insert(new_prizes, card)
            table.insert(new_prizes, new_card)
            card_node = card[SCHEME.CARD]
            new_card_node = new_card[SCHEME.CARD]
            gui.set_enabled(new_card_node, true)
            card.position = gui.get_position(card_node)
            new_card.position = card.position
        end 
        self.prize_cards_col = sort_cards(#new_prizes, new_prizes)
        local count = #self.prize_cards_col
        local counter = function(self)
            count = count - 1
            if count == 0 and callback then
                callback(self)
            end
        end
        for key, card in pairs(self.prize_cards_col) do
            card_node = card[SCHEME.CARD]
            gui.set_position(card_node, card.position)
            ui_animate.fly_to(self, card_node, card.start_pos, speed, function()
                snd.play_snd(snd.data.SND.chest_card)
                gui.play_particlefx(card[SCHEME.BACK_FX])
                counter(self)
            end, delay)
        end
    end
end

return M
