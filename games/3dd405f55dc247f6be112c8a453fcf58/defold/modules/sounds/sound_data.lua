local M = {}

M.SND = {}
M.SND.coin_get = {
  snd = "game#coin_get",
  loaded = false
}
M.SND.game_defeat = {
  snd = "game#game_defeat",
  loaded = false
}
M.SND.game_m_bomb_explosion = {
  snd = "game#game_m_bomb_explosion",
  gate_time = 0,
  loaded = false
}
M.SND.game_m_ice_crash = {
  snd = "game#game_m_ice_crash",
  loaded = false
}
M.SND.game_plate_change = {
  snd = "game#game_plate_change",
  loaded = true
}
M.SND.game_plate_match = {
  snd = "game#game_plate_match",
  loaded = true
}
M.SND.game_plate_select = {
  snd = "game#game_plate_select",
  loaded = true
}
M.SND.game_plates_appear = {
  snd = "game#game_plates_appear",
  loaded = true
}
M.SND.game_start = {
  snd = "game#game_start",
  prop = {delay = 0.5},
  loaded = false
}
M.SND.game_win = {
  snd = "game#game_win",
  loaded = false
}
M.SND.round_win = {
  snd = "game#round_win",
  loaded = false
}
M.SND.game_get_star = {
  snd = "game#game_get_star",
  loaded = false
}
M.SND.monster_change = {
  snd = "game#monster_change",
  loaded = false
}
M.SND.booster_rocket = {
  snd = "game#booster_rocket",
  gate_time = 0
}
M.SND.chest_card = {
  snd = "game#chest_card",
  loaded = false
}
M.SND.booster_hint = {
  snd = "game#booster_hint",
  loaded = false
}
M.SND.star_1 = {
  snd = "game#star_1",
  loaded = false
}
M.SND.star_2 = {
  snd = "game#star_2",
  loaded = false
}
M.SND.star_3 = {
  snd = "game#star_3",
  loaded = false
}
M.SND.game_wood = {
  snd = "game#game_wood",
  loaded = false
}
M.SND.coin_burst = {
  snd = "game#coin_burst",
  loaded = false
}
M.SND.game_shuffle = {
  snd = "game#game_shuffle",
  loaded = false
}
M.SND.game_shuffle_yes = {
  snd = "game#game_shuffle_yes",
  loaded = false
}
M.SND.game_m_convey = {
  snd = "game#game_m_convey",
  loaded = false
}
M.SND.game_m_wind = {
  snd = "game#game_m_wind",
  loaded = false
}
M.SND.game_m_bomb_counter = {
  snd = "game#game_m_bomb_counter",
  loaded = false
}

M.SND.collection_off = {
  snd = "map#collection_off",
  loaded = false
}
M.SND.collection_on = {
  snd = "map#collection_on",
  loaded = false
}
M.SND.menu_section_button = {
  snd = "map#menu_section_button",
  loaded = false
}
M.SND.menu_swap = {
  snd = "map#menu_swap",
  loaded = false
}
M.SND.purchase_monster = {
  snd = "map#purchase_monster",
  loaded = false
}
M.SND.tree_revive = {
  snd = "map#tree_revive",
  loaded = false
}
M.SND.branches_tap = {
  snd = "map#branches_tap",
  loaded = false
}
M.SND.tree_monster_shine = {
  snd = "map#tree_monster_shine",
  loaded = false
}


M.SND.chest_card_take = {
  snd = "main#chest_card_take",
  loaded = false
}
M.SND.chest_card = {
  snd = "main#chest_card",
  loaded = false
}
M.SND.chest_down = {
  snd = "main#chest_down",
  loaded = false
}
M.SND.chest_lock = {
  snd = "main#chest_lock",
  loaded = false
}
M.SND.chest_no_key = {
  snd = "main#chest_no_key",
  loaded = false
}
M.SND.chest_open = {
  snd = "main#chest_open",
  loaded = false
}
M.SND.popup_close = {
  snd = "main#popup_close",
  loaded = false
}
M.SND.popup_open = {
  snd = "main#popup_open",
  loaded = false
}
M.SND.popup_scroll = {
  snd = "main#popup_scroll",
  loaded = false
}
M.SND.ui_button = {
  snd = "main#ui_button",
  loaded = false
}
M.SND.ui_button_disable = {
  snd = "main#ui_button_disable",
  loaded = false
}
M.SND.purchase_spend = {
  snd = "main#purchase_spend",
  loaded = false
}
M.SND.purchase_get = {
  snd = "main#purchase_get",
  loaded = false
}
M.SND.leaves_appear = {
  snd = "main#leaves_appear",
  loaded = false
}
M.SND.leaves_disappear = {
  snd = "main#leaves_disappear",
  loaded = false
}

M.MSC = {}
M.MSC.track = {
  snd = {"main#music_1", "main#music_2"},
  loaded = false
}

return M
