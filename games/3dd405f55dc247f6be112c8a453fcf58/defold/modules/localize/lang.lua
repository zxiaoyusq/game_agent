local i18n = require 'modules.localize.i18n.init'

local M = {}

M.DEFAULT_LANGUAGE = "en"

local curr_lang = M.DEFAULT_LANGUAGE
local RES_PATH = "/custom/languages/"
M.EXTERNAL_PATH = nil

local PREFIX_SETTINGS_FILE = "settings_"
local FONT_KEY = "font"
local SCALE_KEY = "scale"

local ALL_LANG_OPTIONS_FILE = "lang.json"

local settings_table
local all_lang

local function load_file(filename)
  local file = nil
  if M.EXTERNAL_PATH then
    local f = io.open(M.EXTERNAL_PATH..filename, "r")
    if f then
      file = f:read("*all")
      f:close()
    end
  end
  if not file then
    file = sys.load_resource(RES_PATH..filename)
  end
  return file
end

local function load_lang(lang)
  local data = nil
  local index = 0
  while not data do
    index = index + 1
    data = load_file(lang[index]..".json")
  end
  curr_lang = lang[index]
  local data_table = json.decode(data)
  i18n.load(data_table)
  i18n.setLocale(curr_lang)
  settings_table = json.decode(load_file(PREFIX_SETTINGS_FILE..curr_lang..".json"))
  print("CURRENT LANGUAGE:", curr_lang)
end

function M.init(loaded_language, resources_path, option_file)
  RES_PATH = resources_path or RES_PATH
  ALL_LANG_OPTIONS_FILE = option_file or ALL_LANG_OPTIONS_FILE
  all_lang = json.decode(load_file(ALL_LANG_OPTIONS_FILE)).lang
  local lang = {}
  local info = sys.get_sys_info()
  local device_lang
  if info.device_language then
    device_lang = string.sub(info.device_language, 1, 2)
  else
    device_lang = info.language
  end
  device_lang = all_lang.associations[device_lang] or device_lang
  if not loaded_language then
    table.insert(lang, device_lang .. "_" .. info.territory) -- zh_TW and so on
    table.insert(lang,  device_lang) -- en, ru, zh etc
  else
    table.insert(lang,  loaded_language)
  end
  table.insert(lang, M.DEFAULT_LANGUAGE) -- default lang
  load_lang(lang)
end

function M.by_key(node, param, key)
  M.set_node_properties(node, key)
  local txt = M.txp(key, param)
  assert(txt, "HAS NO TRANSLATION FOR KEY: "..key)
  gui.set_text(node, txt)
end

function M.set_node_properties(node, key)
  if settings_table[curr_lang][key] and settings_table[curr_lang][key][SCALE_KEY] then
    local scale = gui.get_scale(node)
    local set_scale = settings_table[curr_lang][key][SCALE_KEY]
    scale.x = set_scale.x
    scale.y = set_scale.y
    gui.set_scale(node, scale)
  end
  local font = nil
  if settings_table[curr_lang][key] and settings_table[curr_lang][key][FONT_KEY] then
    font = settings_table[curr_lang][key][FONT_KEY]
  elseif settings_table[curr_lang][FONT_KEY] then
    font = settings_table[curr_lang][FONT_KEY]
  end
  if font then
    gui.set_font(node, font)
  end
end

function M.get_all_lang_list()
  return all_lang.list
end

function M.get_current_lang()
  return curr_lang
end

function M.by_node_name(node_name, param)
  M.by_key(gui.get_node(node_name), param, node_name)
end

function M.by_node_text(node, param)
  M.by_key(node, param, string.gsub(gui.get_text(node), "\n", ""))
end

function M.by_names(node_names, params)
  if params then
    for i, v in ipairs(node_names) do
      M.by_key(gui.get_node(v), params[i], v)
    end
  else
    for i, v in ipairs(node_names) do
      M.by_key(gui.get_node(v), nil, v)
    end
  end
end

function M.txt(key)
  return i18n(key)
end

function M.txp(key, param)
  if param and type(param) ~= "table" then
    param = {count = param}
  end
  return i18n(key, param)
end

return M
