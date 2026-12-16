local M = {}

-- preloaded collections
M.PRELOADED = {
  "main_loader:/loader/preloaded_sources#sounds"
}

-- pathes
M.PATH_OBJ = "."
M.PATH_COMP = "#"
M.PATH_RENDER = "@render:"
M.PATH_SYSTEM = "@system:"

M.PATH_GAME_OBJECTS_FACTORY = "factories#object"
M.PATH_ICE_CRASH_FX_FACTORY = "factories#ice_crash_particle"
M.PATH_BOMB_BAKER_FX_FACTORY = "factories#bomb_barker"
M.PATH_UNKNOWN_CRASH_FX_FACTORY = "factories#unknown_crash"
M.PATH_HINT_FX_FACTORY = "factories#hint_particle"
M.PATH_ROCKET_FX_FACTORY = "factories#fly_rocket"
M.PATH_ROCKET_EXPL_FX_FACTORY = "factories#expl_rocket"
M.PATH_BOMB_EXPL_FX_FACTORY = "factories#bomb_explosion"
M.PATH_GAME_LINE_FACTORY = "factories#line"
M.PATH_CELL_ICON_FACTORY = "factories#cell_icon"
M.PATH_MATCH_FX = {
  "factories#match_1fx",
  "factories#match_2fx",
  "factories#match_3fx"
}
M.PATH_GAME_TUTOR_HELP_FACTORY = "factories#tutorial_help"
M.PATH_GAME_LOGIC = "game:/init_obj#entry_point"
M.PATH_GAME_UI = "game:/ui"
M.PATH_GAME_UI_TOP_BAR = "game:/ui#top_bar"
M.PATH_GAME_UI_LEFT_BAR = "game:/ui#left_bar"
M.PATH_APP_ENTRY_POINT = "main_loader:/loader/_entry_point#app_entry_point"
M.PATH_LOADER = "main_loader:/loader/_grass#grass"
M.PATH_SPINER = "main_loader:/loader/_spiner#spiner"
M.PATH_TUTOR_FINGER = "main_loader:/loader/_tutor_finger#tutor_finger"
M.PATH_POPUP_BKG = "main_loader:/loader/_popup_bkg#popup_bkg"
M.PATH_MAIN_MENU_UI = "map:/ui"
M.PATH_MAIN_MENU_MAP = "map:/ui#map"
M.PATH_MONEY_BAR = "ui#money_top_bar"
M.PATH_GAME_DARK = "dark#sprite"
M.PATH_GAME_CAMERA = "camera#script"
M.PATH_PRELOADER = "main_loader:/preloader#preloader"

-- screens
M.SCREEN_GAME = hash("game")
M.SCREEN_MAP = hash("map")

-- popups
M.POPUP_END_NO_MOVES = hash("no_more_moves")
M.POPUP_PAUSE = hash("pause")
M.POPUP_LOOSE_LEVEL = hash("loose_level")
M.POPUP_END_LEVEL = hash("end_level")
M.POPUP_START = hash("start")
M.POPUP_WIN = hash("win")
M.POPUP_WIN_CHEST = hash("win_chest")
M.POPUP_NO_TIME = hash("no_more_times")
M.POPUP_UPGRADE = hash("upgrade")
M.POPUP_SETTINGS = hash("settings")
M.POPUP_GEMS_SHOP = hash("gems_shop")
M.POPUP_BUY_SLOT = hash("niche_purchase")
M.POPUP_INFO = hash("info")
M.POPUP_QUIT = hash("quit")
M.POPUP_TUTORIAL = hash("tutorial")
M.POPUP_CHEST_PURCHASE = hash("chest_purchase")
M.POPUP_PRIVACY_EULA = hash("privacy_eula")
M.POPUP_BOOSTER_HINT_PURCHASE = hash("booster_hint_purchase")
M.POPUP_BOOSTER_ROCKET_PURCHASE = hash("booster_rocket_purchase")
M.POPUP_TUTORIAL_UPGRADE = hash("tutorial_upgrade")
M.POPUP_MAIN_MENU = hash("main_menu")
M.POPUP_TUTORIAL_TIPS = hash("tutorial_tips")
M.POPUP_GEMS_OFFER_1 = hash("gems_offer_1")
M.POPUP_GEMS_OFFER_2 = hash("gems_offer_2")
M.POPUP_GEMS_OFFER_3 = hash("gems_offer_3")
M.POPUP_REWARD = hash("reward")
M.POPUP_REWARDED_VIDEO = hash("rewarded_video")
M.POPUP_RATE_US = hash("rete_us")
M.POPUP_GDPR = hash("gdpr")
M.POPUP_CONFIRM = hash("confirm")
M.POPUP_WELL_DONE = hash("well_done")

-- custom events
M.C_RESTART_LEVEL = hash("C_RESTART_LEVEL")
M.C_SUBLEVEL_FINISH = hash("C_SUBLEVEL_FINISH")
M.C_SHOW_END_POPUP = hash("C_SHOW_END_POPUP")
M.C_BAR_UPDATE = hash("C_BAR_UPDATEs")
M.C_SHOW = hash("c_show")
M.C_HIDE = hash("c_hide")
M.C_SHOWED = hash("C_SHOWED")
M.C_HIDED = hash("C_HIDED")
M.C_HIDED_FINGER = hash("C_HIDED_FINGER")
M.C_UPDATE_LANGUAGE = hash("C_UPDATE_LANGUAGE")
M.C_UPDATE_WALLET = hash("C_UPDATE_WALLET")
M.C_BLOCK_AUTO_WALLET = hash("C_BLOCK_AUTO_WALLET")
M.C_UNBLOCK_AUTO_WALLET = hash("C_UNBLOCK_AUTO_WALLET")
M.C_UPDATE_COLLECTION = hash("C_UPDATE_COLLECTION")
M.C_ATTENTION_TO_KEY = hash("C_ATTENTION_TO_KEY")
M.C_ATTENTION_TO_GEM = hash("C_ATTENTION_TO_GEM")
M.C_ATTENTION_TO_COIN = hash("C_ATTENTION_TO_COIN")
M.C_GET_POS = hash("C_GET_POS")
M.C_END_LEVEL = hash("C_END_LEVEL")
M.C_SHOW_SHUFFLE = hash("C_SHOW_SHUFFLE")
M.C_SHOW_NO_TIME = hash("C_SHOW_NO_TIME")
M.C_CLOSE = hash("C_CLOSE")
M.C_TAKE_CARD = hash("C_TAKE_CARD")
M.C_LOADED = hash("C_LOADED")
M.C_MONSTER_ADDED = hash("C_MONSTER_ADDED")
M.C_SUCCESS = hash("C_SUCCESS")
M.C_FAIL = hash("C_FAIL")
M.C_START_SAVE_LISTNER = hash("C_START_SAVE_LISTNER")
M.C_OFFER_RESPONSE = hash("C_OFFER_RESPONSE")
M.C_SPLASH_DELETE = hash("splash_delete")
M.C_PRELOADER_SHOWED = hash("C_PRELOADER_SHOWED")
M.C_INIT_SERVICE = hash("C_INIT_SERVICE")

M.C_MOREGAMES = hash("moregames")

-- render_script
M.WINDOW_RESIZED = hash("window_resized")
M.CLEAR_COLOR = hash("clear_color")
M.SET_VIEW_PROJECTION = hash("set_view_projection")

M.SET_TIME_STEP = hash("set_time_step")

-- load
M.ASYNC_LOAD = hash("async_load")
M.SYNC_LOAD = hash("load")
M.PROXY_LOADED = hash("proxy_loaded")

-- sprites
M.PLAY_ANIMATION = hash("play_animation")

-- objects
M.ENABLE = hash("enable")
M.DISABLE = hash("disable")
M.PROP_SCALE = hash("scale")
M.PROP_SCALE_Y = hash("scale.y")
M.PROP_EULER_Z = hash("euler.z")
M.SET_PARENT = hash("set_parent")

-- layouts
M.LAYOUT_CHANGED = hash("layout_changed")

M.L_LANDSCAPE = hash("L_LANDSCAPE")

-- system
M.S_EXIT = hash("exit")

--other
M.IS_RUNNING = "running"

--camera
M.C_CAMERA_SHAKE = hash("C_CAMERA_SHAKE")
M.C_CAMERA_GO = hash("C_CAMERA_GO")
M.REMOVE_CAMERA_FOCUS = hash("release_camera_focus")
M.ADD_CAMERA_FOCUS = hash("acquire_camera_focus")

return M
