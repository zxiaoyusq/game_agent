local M = {}

---Centers text and icon relative to their total width. Text should be `child` of icon.
---@param text_node node text node
---@param icon_node node icon node
function M.centrate_text_with_icon(text_node, icon_node)
    local metr = gui.get_text_metrics_from_node(text_node)
    local scl = gui.get_scale(text_node).x
    local scl_i = gui.get_scale(icon_node).x
    local pos_i = gui.get_position(icon_node)
    local pos = gui.get_position(text_node)
    local w = metr.width * scl * scl_i
    local icon_w = gui.get_size(icon_node).x * scl_i
    local width = w + icon_w + (math.abs(pos.x) - icon_w / 2) * scl_i
    pos_i.x = width / 2 - (icon_w / 2)
    gui.set_position(icon_node, pos_i)
end

---Centers text and image relative to their total width
---@param text_node node text node
---@param icon_node node image node
---@param distance number distance between two nodex. Default `10`
---@param x number x offset
function M.centrate_text_with_img(text_node, icon_node, distance, x)
    if distance == nil then
        distance = 10
    end
    x = x or 0
    local p = gui.get_position(text_node)
    local p_i = gui.get_position(icon_node)
    local metr = gui.get_text_metrics_from_node(text_node)
    local scl = gui.get_scale(text_node).x
    local w = metr.width * scl
    local scl_i = gui.get_scale(icon_node).x
    local w_i = gui.get_size(icon_node).x * scl_i
    local width = w + w_i + distance
    x = x - width / 2 + w
    p.x = x
    gui.set_position(text_node, p)
    p_i.x = x + w_i / 2 + distance
    gui.set_position(icon_node, p_i)
    gui.set_pivot(text_node, gui.PIVOT_E)
    gui.set_pivot(icon_node, gui.PIVOT_CENTER)
end

return M
