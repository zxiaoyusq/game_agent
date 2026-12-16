local M = {}

M.INIT = hash("init")
M.INITED = hash("inited")
M.CLICK_TO_TILE = hash("click_to_tile")
M.ADD_FRAME_TO_TILE = hash("add_frame_to_tile")
M.REMOVE_TILE_FRAME = hash("remove_tile_frame")
M.DRAW_LINE = hash("draw_line")
M.END_MOVE = hash("end_move")
M.NO_MOVE_CHECK = hash("no_move_check")
M.NO_ACTION = hash("NO_ACTION")

M.SHUFFLE = hash("shuffle")
M.ADD_TIME = hash("add_time")
M.HINT = hash("hint")
M.ROCKET = hash("rocket")
M.END_ROCKET = hash("end_rocket")

return M
