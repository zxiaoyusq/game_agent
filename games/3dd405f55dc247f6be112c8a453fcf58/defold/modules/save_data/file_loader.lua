local M = {}

local FILES_TABLE
local MANIFEST_FILE = {"manifest.json", "manifest.lua"}
local RES_PATH = "/custom/"

local JSON = ".json"
local LUA = ".lua"

function M.load_file(path)
    local result, file
    if string.find(path, LUA) then
        file = sys.load_resource(path)
        if file then
            result = loadstring(file)()
        end
    elseif string.find(path, JSON) then
        file = sys.load_resource(path)
        if file then
            result = json.decode(file)
        end
    end
    if file then
        print("FILE LOADER: load file:", path)
    else
        error("FILE LOADER: file not loaded: " .. path)
    end
    return result
end

M.load_one_by_one = coroutine.create(function(path, filesList, save_to)
    if not save_to then
        save_to = {}
    end
    if string.sub(path, 1, 1) ~= "/" then
        path = "/" .. path
    end
    for table, list in pairs(filesList) do
        if not save_to then
            save_to[table] = {}
        end
        if list.ver then
            save_to[table] = M.load_file(path .. list.path)
            coroutine.yield()
        else
            for key, config in pairs(list) do
                save_to[table][key] = M.load_file(path .. config.path)
                coroutine.yield()
            end
        end
    end
    print("FILE LOADER: All files loaded.")
    return true
end)

function M.process(sate_to)
    local done, files_load_done = coroutine.resume(M.load_one_by_one, RES_PATH, FILES_TABLE, sate_to)
    if not done then
        print("FILE LOADER: " .. files_load_done)
    end
    if files_load_done == true then
        return true
    end
end

function M.init(path)
    if path then
        FILES_TABLE = M.load_file(path .. MANIFEST_FILE[1]) or M.load_file(path .. MANIFEST_FILE[2])
    end
    if FILES_TABLE then
        RES_PATH = ""
    else
        FILES_TABLE = M.load_file(RES_PATH .. MANIFEST_FILE[1]) or M.load_file(RES_PATH .. MANIFEST_FILE[2])
    end
end

function M.final()
    FILES_TABLE = nil
end

return M
