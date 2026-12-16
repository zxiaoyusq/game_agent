local M = {}

M.FIRST_GAME_START = hash("FIRTS_GAME_START")
M.FIRST_COMMERCIAL_BREAK = hash("FIRST_COMMERCIAL_BREAK")
M.LVL_START = hash("LVL_START")
M.LVL_WIN = hash("LVL_WIN")
M.LVL_DATA = hash("LVL_DATA")
M.SPENT_GEMS = hash("SPENT_GEMS")
M.EARN_GEMS = hash("EARN_GEMS")
-- M.SPENT_COINS = hash("SPENT_COINS")
M.SHOW_AD = hash("SHOW_AD")
M.IAP = hash("IAP")
M.TUTOR = hash("TUTOR")
M.CHEST_GAME = hash("CHEST_GAME")

M.P = {}
M.P.lvl = "level_"
M.P.COLON = ":"
M.P._ = "_"
M.P._C = "_c"
M.P.level_params = "level_params"
M.P.restarts = "restarts"
M.P.score_percent = "score_percent"
M.P.shuffle_show = "shuffle_show"
M.P.shuffle_made = "shuffle_made"
M.P.hint_use = "hint_use"
M.P.rocket_use = "rocket_use"
M.P.file_name = "file_name"
M.P.file_name_circle = "file_name_circle"
M.P.place = "place"
M.P.monster = "monster"
M.P.keys = "keys"
M.P.amount = "amount"
M.P.item_type = "item_type"
M.P.currency = "currency"
M.P.item_id = "item_id"
M.P.chest_drop = "chest_drop"
M.P.chest_open = "chest_open"

M.T = {}
M.T.SHUFFLE = "shuffle_"
M.T.CHEST = "chest_"
M.T.KEYS = "keys"
M.T.GEMS = "gems"
M.T.HINTS = "hints"
M.T.ROCKETS = "rockets"
M.T.IAP_SHOP = "iap_shop_"
M.T.IAP_OFFER_1 = "iap_offer_1_"
M.T.IAP_OFFER_2 = "iap_offer_2_"
M.T.IAP_OFFER_3 = "iap_offer_3_"
M.T.GEMS_ = "gems_"
M.T.OFFER_1_ = "offer_1_"
M.T.OFFER_2_ = "offer_2_"
M.T.OFFER_3_ = "offer_3_"
M.T.STEP_ = "step_"
M.T.DONE = "done"


M.PLACE = {}
M.PLACE.SHUFFLE = "shuffle"
M.PLACE.WINPOPUP = "win_popup"
M.PLACE.MAINMENU = "mainmenu"
M.PLACE.NO_TIME = "no_time"
M.PLACE.MAP = "place_map"
M.PLACE.HINT = "buy_hint"
M.PLACE.ROCKET = "buy_rocket"
M.PLACE.REPLACE = "buy_replace"
M.PLACE.OFFER_PUPUP_STARS = "offer_popup_with_stars"

M.AD = {}
M.AD.FREE_HINT = "ad_free_hint"
M.AD.FREE_GEMS = "ad_free_gems"
M.AD.FREE_ROCKET = "ad_free_rocket"

return M
