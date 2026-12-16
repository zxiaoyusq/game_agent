local M = {}

-- tutorials

M.TUTOR_FIRST_LEVEL = 1
M.TUTOR_CARDS = 2
M.TUTOR_CHEST = 3
M.TUTOR_OPEN_CHEST = 4
M.TUTOR_BUY_CHEST = 5
M.TUTOR_FREE_KEYS = 6
M.TUTOR_HINTS = 7
M.TUTOR_ROCKET = 8
M.TUTOR_SHUFFLES = 9

M.TUTORS = {
  M.TUTOR_FIRST_LEVEL,
  M.TUTOR_CARDS,
  M.TUTOR_CHEST,
  M.TUTOR_OPEN_CHEST,
  M.TUTOR_FREE_KEYS,
  M.TUTOR_HINTS,
  M.TUTOR_ROCKET,
  M.TUTOR_SHUFFLES
}

--levelconfig
M.MODE_HOW_TO_PLAY = 0
M.MODE_LEISURE = 1
M.MODE_TIME = 2

--links
M.SUPPORT_LINK = "https://www.what.games/en/support"--"mailto:support@potatojam.com?subject=Monster%20Duo&body=%0A%0A%0A------%0A"
M.LINKS_RATE_US = {
  ["Android"] = "https://play.google.com/store/apps/details?id="..sys.get_config("android.package"),
  ["iPhone OS"] = "https://itunes.apple.com/app/id1457822310?action=write-review",
  ["Windows"] = "http://potatojam.com",
  ["Darwin"] = "http://potatojam.com",
  ["HTML5"] = "https://yandex.ru/games/app/144991?utm_source=game_header_title&info=true"
}

M.EULA = "https://www.what.games/en/eula/"
M.POLICY = "https://www.what.games/en/pp/"
M.TOS = "https://www.what.games/en/tos/"

--game
M.TAP_REACTION_POWER = 5
M.BEFORE_SHUFFLE_ANIM_TIME = 0.6
M.MATCH_REACTION_POWERS = {0, 2, 4, bomb = 20}
M.OPEN_EGG_BIG_SCALE_TO = vmath.vector3(1.08, 1.08, 1)
M.OPEN_EGG_SMALL_SCALE_TO = vmath.vector3(0.7, 0.7, 1)
M.GAME_SHADOW = vmath.vector4(1, 1, 1, 0.7)

--main menu
M.TOP_MENU_LABEL_SHOW_TIME = 0.3
M.CARD_UPGRADE_BOUNCE_TIME = 0.15
M.HINT_PARTICLE_SPEED = 3
M.LABEL_SHOW_TIME = 0.2
M.LABEL_HIDE_TIME = 0.1
M.MAIN_MENU_CARDS_SPEED = 40
M.MINICHEST_SHOW_SPEED = 5
M.CHEST_FLY_MINUS_KEY_SPEED = 1
M.CHEST_FLY_KEY_BUY_SPEED = 20
M.TOP_BAR_STAR_FLY_SPEED = 10
M.WIN_POPUP_CHANGE_SPEED = 40
M.FREE_SPACE_BETWEEN_CARDS_WIN_CHEST_POPUP = 20
M.CARDS_FLY_SPEED = 20
M.TUTOR_WAIT_BEFORE_SHOW_FINGER_STEP_OPEN_CHEST = 3
M.PAUSE_BEFORE_SHOW_FINGER_IF_HAVE_KEYS = 10
M.PAUSE_BEFORE_SHOW_FINGER_IF_CAN_OPEN_CHEST = 3
M.LENGHT_OF_OPEN_CHEST_ANIMATION = 1.5
M.MAP_TREE_MOVE = 0.4
M.TAP_TREE_MOVE_SPEED = 0.8
M.TREE_MOVE_PIXELS = 90
M.TAP_TREE_MOVE_PIXELS = 50
M.PAUSE_BEFORE_SHOW_ARROW_AND_FINGER = 2

M.PURCHASE_CHEST_TILE_COLORS = {
  [5] = vmath.vector4(0.96, 0.27, 1, 1),
  [6] = vmath.vector4(1, 0.73, 0, 1),
  [7] = vmath.vector4(0.94, 0.1, 0.13, 1)
}

M.GRASS_ANIMATIONS = {
  [0] = hash("stage_0"),
  [1] = hash("stage_1"),
  [2] = hash("stage_2"),
  [3] = hash("stage_2")
}

--gui layers
M.GUI_ORDER_LEFT_BAR = 1
M.GUI_ORDER_MAIN_MENU = 4
M.GUI_ORDER_MAIN_MENU_TABS = 5
M.GUI_ORDER_POPUP_BKG = 6
M.GUI_ORDER_STANDART_POPUP = 7
M.GUI_ORDER_POPUP_UNDER_POPUP = 8
M.GUI_ORDER_TOP_BAR_BEFORE_START_GAME = 9
M.GUI_ORDER_INFO_POPUP = 9
M.GUI_ORDER_GRASS = 10
M.GUI_ORDER_PRELOADER = 11
M.GUI_ORDER_MONEY_TOP_BAR = 12
M.GUI_ORDER_TOP_BAR = 12
M.GUI_ORDER_SPINER = 14
M.GUI_ORDER_GRDPR_POPUP = 15

M.BTN_FRAMES = {
  [1] = hash("switch_btn"),
  [2] = hash("switch_btn_passive"),
}

M.BAR_MULT_NAMES = {
  [1] = hash("bar_mult_1"),
  [2] = hash("bar_mult_2"),
  [3] = hash("bar_mult_3"),
  [4] = hash("bar_mult_4"),
  [6] = hash("bar_mult_6")
}

M.TREE_HEART_AMIMS = {
  [0] = hash("tree_heart_idle_0"),
  [1] = hash("tree_heart_idle_1"),
  [2] = hash("tree_heart_idle_2"),
  [3] = hash("tree_heart_idle_2"),
}

M.BAR_MULT_COLORS = {
  [1] = vmath.vector4(1, 1, 1, 1),
  [2] = vmath.vector4(0.73, 1, 0, 1),
  [3] = vmath.vector4(1, 0.84, 0, 1),
  [4] = vmath.vector4(0.18, 0.62, 1, 1),
  [6] = vmath.vector4(0.89, 0.18, 1, 1)
}

M.BAR_ICO_KEY = {
  [M.MODE_HOW_TO_PLAY] = {
    [1] = hash("bar_star_off"),
    [2] = hash("bar_star_on")
  },
  [M.MODE_LEISURE] = {
    [1] = hash("bar_star_off"),
    [2] = hash("bar_star_on")
  },
  [M.MODE_TIME] = {
    [1] = hash("bar_star_off"),
    [2] = hash("bar_star_on")
  }
}

M.POPUP_STARS = {"star_off", "star_on"}
M.POPUP_STARS_COINS = {"star_coins_off", "star_coins"}
M.POPUP_STARS_CHEST = {"star_chest_off", "star_chest"}
M.POPUP_STARS_KEYS = {"star_key_off", "star_key"}

M.POPUP_STARS_ICONS = {M.POPUP_STARS_COINS, M.POPUP_STARS_CHEST, M.POPUP_STARS_KEYS}

M.CHEST_IDLE_ANIMS = {
  [ - 1] = hash("chest_opened"),
  [0] = hash("idle_chest_0"),
  [1] = hash("idle_chest_1"),
  [2] = hash("idle_chest_2"),
  [3] = hash("idle_chest_3"),
  [4] = hash("idle_chest_4")
}

M.CHEST_ACTIVE_ANIMS = {
  [0] = hash("chest_open"),
  [1] = hash("lock_open_1"),
  [2] = hash("lock_open_2"),
  [3] = hash("lock_open_3"),
  [4] = hash("lock_open_4")
}

M.CHEST_SPINE_SCENE = {
  [2] = hash("chest_2"),
  [3] = hash("chest_3"),
  [4] = hash("chest_4"),
  [5] = hash("chest_5"),
  [6] = hash("chest_6"),
  [7] = hash("chest_7")
}

M.BAR_IMAGE_DEPEND_OF_MODE = {
  [M.MODE_HOW_TO_PLAY] = hash("bar_filler_blue"),
  [M.MODE_LEISURE] = hash("bar_filler_blue"),
  [M.MODE_TIME] = hash("bar_filler_red")
}

M.MULT_IMAGE_DEPEND_OF_MODE = {
  [M.MODE_HOW_TO_PLAY] = hash("bar_mult_blue"),
  [M.MODE_LEISURE] = hash("bar_mult_blue"),
  [M.MODE_TIME] = hash("bar_mult_red")
}

M.SCORE_BOUNNCE_CHANGE_IN = vmath.vector3(1.2, 1.2, 1)
M.MULT_BOUNNCE_CHANGE_IN = vmath.vector3(1.2, 1.2, 1)
M.BAR_STAR_IN = vmath.vector3(1.2, 1.2, 1)
M.HINT_NUM_BOUNNCE_IN = vmath.vector3(1.2, 1.2, 1)
M.BONUS_TIME_BOUNCE_TO = vmath.vector3(1.2, 1.2, 1)
M.SCORES_BOUNCE_TO = vmath.vector3(1, 1, 1)
M.CARD_UPGRADE_BOUNCE_TO = vmath.vector3(1.2, 1.2, 1)
M.END_LEVEL_STAR_SCALE = vmath.vector3(1.2, 1.2, 1)
M.MAP_TREE_INACTIVE_SCALE = vmath.vector3(0.95, 0.95, 1)
M.MAP_TREE_TAP_SCALE = vmath.vector3(1.05, 1.05, 1)

M.BLACK_ICON = vmath.vector4(0, 0, 0, 1)
M.NORMAL_ICON = vmath.vector4(1, 1, 1, 1)
M.DARK_TREE_ON_THE_MAP = vmath.vector4(0.6, 0.6, 0.6, 1)

M.UPGRADE_POPUP_FREE_CARDS_COUNT = 3

--in-game options
M.SPECIAL_TYPES = -2
M.CELL_TYPES = -1
M.CELL_NO = 0
M.CELL_TYPE_EMPTY = 1
M.CELL_TYPE_SIMPLE = 2
M.CELL_TYPE_WIND_R = 3
M.CELL_TYPE_WIND_U = 4
M.CELL_TYPE_WIND_L = 5
M.CELL_TYPE_WIND_D = 6
M.CELL_TYPE_CONVEY_R = 7
M.CELL_TYPE_CONVEY_U = 8
M.CELL_TYPE_CONVEY_L = 9
M.CELL_TYPE_CONVEY_D = 10

local WIND_SPRITE = hash("play_icon_wind")
local CONVEY_SPRITE = hash("play_icon_convey")

local D_RIGHT = vmath.vector3(0, 0, 0)
local D_UP = vmath.vector3(0, 0, 90)
local D_LEFT = vmath.vector3(0, 0, 180)
local D_DOWN = vmath.vector3(0, 0, 270)

M.CELL_ICONS_ROTATIONS = {
  [M.CELL_TYPE_WIND_R] = {rotate = D_RIGHT, sprite = WIND_SPRITE},
  [M.CELL_TYPE_WIND_U] = {rotate = D_UP, sprite = WIND_SPRITE},
  [M.CELL_TYPE_WIND_L] = {rotate = D_LEFT, sprite = WIND_SPRITE},
  [M.CELL_TYPE_WIND_D] = {rotate = D_DOWN, sprite = WIND_SPRITE},
  [M.CELL_TYPE_CONVEY_R] = {rotate = D_RIGHT, sprite = CONVEY_SPRITE},
  [M.CELL_TYPE_CONVEY_U] = {rotate = D_UP, sprite = CONVEY_SPRITE},
  [M.CELL_TYPE_CONVEY_L] = {rotate = D_LEFT, sprite = CONVEY_SPRITE},
  [M.CELL_TYPE_CONVEY_D] = {rotate = D_DOWN, sprite = CONVEY_SPRITE},
}

M.TILE_TYPE_SIMPLE = 41
M.TILE_TYPE_ICE = 42
M.TILE_TYPE_UNKNOWN = 43

M.CAN_GENERATE_HERE = {
  [M.TILE_TYPE_SIMPLE] = true,
  [M.TILE_TYPE_ICE] = true,
  [M.TILE_TYPE_UNKNOWN] = true
}

M.CAN_TAP_TO = {
  [M.TILE_TYPE_SIMPLE] = true
}

M.EFFECT_TAP = {
  [M.TILE_TYPE_UNKNOWN] = true
}

M.EFFECT_NO_ACTION = {
  [M.TILE_TYPE_ICE] = true
}

M.START_INDEX_OF_TILES = 81

M.EFFECT_SPRITES = {
  [M.TILE_TYPE_ICE] = hash("play_ice"),
  [M.TILE_TYPE_UNKNOWN] = hash("play_unknown"),
}

M.ACTIVE_TILE_FRAME = hash("play_tile_active")
M.TILE_LINE = hash("play_tile_line")
M.TILE_TURN = hash("play_tile_turn")

-- special tiles
M.SPECIAL_BOMB_TYPE = 100

M.SPECIAL_STEP = {
  [M.SPECIAL_BOMB_TYPE] = 2
}

-- num collection -> number of moster -> lvl of monster

function M.get_icon_name(col, num, lvl)
  for i = lvl, 0, - 1 do
    if M.TILE_SPRITES[col][num][i] then
      return M.TILE_SPRITES[col][num][i]
    end
  end
end

M.TILE_SPRITES = {
  [M.SPECIAL_TYPES] = {
    [M.SPECIAL_BOMB_TYPE] = {
      [0] = hash("play_bomb")
    }
  },
  [M.CELL_TYPES] = {
    [M.CELL_NO] = {
      [0] = hash("play_block")
    }
  },
  [0] = {
    [1] = {
      [0] = hash("egg_02"),
      [1] = hash("start_egg_01"),
    },
    [2] = {
      [0] = hash("egg_11"),
      [1] = hash("start_egg_02"),
    },
    [3] = {
      [0] = hash("egg_06"),
      [1] = hash("start_egg_03"),
    },
    [4] = {
      [0] = hash("egg_20"),
      [1] = hash("start_egg_04"),
    },
    [5] = {
      [0] = hash("egg_03"),
      [1] = hash("start_egg_05"),
    },
    [6] = {
      [0] = hash("egg_07"),
      [1] = hash("start_egg_06"),
    },
    [7] = {
      [0] = hash("egg_19"),
      [1] = hash("start_egg_07"),
    },
    [8] = {
      [0] = hash("egg_16"),
      [1] = hash("start_egg_08"),
    },
    [9] = {
      [0] = hash("egg_10"),
      [1] = hash("start_egg_09"),
    },
    [10] = {
      [0] = hash("egg_17"),
      [1] = hash("start_egg_10"),
    },
  },
  [1] = {
    [1] = {
      [0] = hash("egg_12"),
      [1] = hash("01_monster_01"),
    },
    [2] = {
      [0] = hash("egg_15"),
      [1] = hash("01_monster_02"),
    },
    [3] = {
      [0] = hash("egg_01"),
      [1] = hash("01_monster_03"),
    },
    [4] = {
      [0] = hash("egg_13"),
      [1] = hash("01_monster_04"),
    },
    [5] = {
      [0] = hash("egg_18"),
      [1] = hash("01_monster_05"),
    },
    [6] = {
      [0] = hash("egg_09"),
      [1] = hash("01_monster_06"),
    },
    [7] = {
      [0] = hash("egg_08"),
      [1] = hash("01_monster_07"),
    },
    [8] = {
      [0] = hash("egg_05"),
      [1] = hash("01_monster_08"),
    },
    [9] = {
      [0] = hash("egg_14"),
      [1] = hash("01_monster_09"),
    },
    [10] = {
      [0] = hash("egg_04"),
      [1] = hash("01_monster_10"),
    }
  },
  [2] = {
    [1] = {
      [0] = hash("egg_02"),
      [1] = hash("02_monster_01"),
    },
    [2] = {
      [0] = hash("egg_11"),
      [1] = hash("02_monster_02"),
    },
    [3] = {
      [0] = hash("egg_06"),
      [1] = hash("02_monster_03"),
    },
    [4] = {
      [0] = hash("egg_20"),
      [1] = hash("02_monster_04"),
    },
    [5] = {
      [0] = hash("egg_03"),
      [1] = hash("02_monster_05"),
    },
    [6] = {
      [0] = hash("egg_07"),
      [1] = hash("02_monster_06"),
    },
    [7] = {
      [0] = hash("egg_19"),
      [1] = hash("02_monster_07"),
    },
    [8] = {
      [0] = hash("egg_16"),
      [1] = hash("02_monster_08"),
    },
    [9] = {
      [0] = hash("egg_10"),
      [1] = hash("02_monster_09"),
    },
    [10] = {
      [0] = hash("egg_17"),
      [1] = hash("02_monster_10"),
    }
  },
  [3] = {
    [1] = {
      [0] = hash("egg_21"),
      [1] = hash("03_monster_01"),
    },
    [2] = {
      [0] = hash("egg_22"),
      [1] = hash("03_monster_02"),
    },
    [3] = {
      [0] = hash("egg_23"),
      [1] = hash("03_monster_03"),
    },
    [4] = {
      [0] = hash("egg_24"),
      [1] = hash("03_monster_04"),
    },
    [5] = {
      [0] = hash("egg_25"),
      [1] = hash("03_monster_05"),
    },
    [6] = {
      [0] = hash("egg_26"),
      [1] = hash("03_monster_06"),
    },
    [7] = {
      [0] = hash("egg_27"),
      [1] = hash("03_monster_07"),
    },
    [8] = {
      [0] = hash("egg_28"),
      [1] = hash("03_monster_08"),
    },
    [9] = {
      [0] = hash("egg_29"),
      [1] = hash("03_monster_09"),
    },
    [10] = {
      [0] = hash("egg_30"),
      [1] = hash("03_monster_10"),
    }
  },
}

---yandex
M.BANNER_DELAY = 3

return M
