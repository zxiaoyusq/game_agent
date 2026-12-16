local M = {}

M.level = {
  curr_data = nil
}

M.level.info = {
  rewarded_shuffle = true,
  rewarded_time = true,
  lvl_mode = 0,
  lvl_stage = 0,
  lvl_col = 0,
  lvl_num = 0,

  total_score = 0,
  score_in_bar = 0,

  total_time = 0,
  time_in_bar = 0
}

M.level.data = {
  [1] = {
    cells = {scheme = nil, count = nil},
    tiles = {scheme = nil, count = nil, copy = nil},
    objects = {scheme = nil, count = nil},
    height = nil,
    width = nil,
    tileset = nil,
    name = nil,
    specials = {}
  }
}

------------------------------------------------------------------------

M.options = {
  is_sound = true,
  is_music = true,
  lvl_col = 1,
  lang = nil,
  double_offer_time = 0,
  double_offer_time_cpu = 0,
  offer_3_time = 0,
  offer_3_next = 0,
  offer_3_reseted = true,
  free_coins_time = 0,
  rewarded_time = 0,
  rate_us = true,
  rate_us_counter = nil
}

M.wallet = {
  hints = 0,
  rockets = 0,
  gems = 0,
  coins = 0,
  keys = 0,
  last_key_use_time = 0,
  last_key_use_time_cpu = 0,
  max_key_index = 1,
  max_chest_index = 1,
  last_chest_type = 0,
  last_chest_count = 0,
  chest_slots = {
    [1] = nil -- type, locks
  },
  buy_chests = {},
  last_free_coins_got_time_cpu = 0,
  last_free_coins_got_time = 0,
  free_coins_wait = true,
  last_free_gems_got_time_cpu = 0,
  last_free_gems_got_time = 0,
  last_free_gems_attempts = 5
}

-- num collection -> number of moster -> table with lvl
M.collection = {
  [0] = {
    [1] = {
      lvl = 1,
      free = 0,
    }
  }
}
-- num collection ->
M.progress = {
  shuffles = 0,
  tutorial_steps_done = {},
  [1] = {
    current_num = 1, -- real level num
    amount_lvl = 0, -- how many levels user play in this collection
    circle = 1, -- how many circles you play
    cards_count = 0, -- count of opened cards
    new_in_row_cards_count = 0 -- count of new cards in row
  },
  [2] = {
    current_num = 1,
    amount_lvl = 0,
    circle = 1,
    cards_count = 0,
    new_in_row_cards_count = 0,
  }
}
-- num collection -> level amount
M.stats = {
  [1] = {
    -- [1] = {
    --   scores = nil,
    --   time = nil,
    --   prize = nil, -- 0 - no prizes, 1 - chest, 2 - key
    --   starts = nil,
    --   shuffle_show = nil,
    --   shuffle_made = nil,
    --   hint_use = nil,
    --   rocket_use = nil
    -- }
  },
  tutor = {},
  just_upd = {},
  payments = {},
  sessions = 0,
  offsets = {} --- 3 numbers. One for each tree
}

return M
