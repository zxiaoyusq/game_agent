local M = {}

local lang = require "modules.localize.lang"
local get_data = require "modules.save_data.get_data"
local user_data = require "modules.save_data.user_data"
local save = require "modules.save_data.save"
local data = require "modules.data"

local title = sys.get_config("project.title")

local N_KEYS = "keys"
local N_SIX_HOURS = "six_hours"
local N_24_HOUSR = "24_hours"

local standart_prefix = '{"data" : {"type" : "'
local standart_postfix = '"}}'

local alerts = {
	[N_KEYS] =
	{
		title = title,
		txt = "txt_notification_1",
		alert = "",
		payload = standart_prefix..N_KEYS..standart_postfix
	},
	[N_SIX_HOURS] =
	{
		title = title,
		txt = "txt_notification_2",
		alert = "",
		payload = standart_prefix..N_SIX_HOURS..standart_postfix
	},
	[N_24_HOUSR] =
	{
		title = title,
		txt = "txt_notification_3",
		alert = "",
		payload = standart_prefix..N_24_HOUSR..standart_postfix
	},
}

M.REG_NOTIF = hash("register_notifications")

local time_step_sek = 14400
local night_after = 23
local morning_after = 10

local is_inited = false
local path = nil

local function remove_notifications(type)
	local all_n = push.get_all_scheduled()
	for i, v in pairs(all_n) do
		local jstype = json.decode(v.payload)
		if jstype.data.type == type then
			push.cancel(i)
		end
	end
end

local function get_possible_time(need_time)
	local time = os.time() + need_time
	local hrs = os.date("*t", time)
	while hrs.hour > night_after or hrs.hour < morning_after do
		time = time + time_step_sek
		hrs = os.date("*t", time)
	end
	return time - os.time()
end

local function register(time, key)
	if M.is_avaliable() then
		if time < 60 then
			return
		end
		if not is_inited then
			is_inited = true
			msg.post(path, M.REG_NOTIF)
		end
		print("NOTIFICATIONS: Register "..key, time)
		remove_notifications(key)
		local al = alerts[key]
		al.alert = lang.txt(al.txt)
		push.schedule(get_possible_time(time), al.title, al.alert, al.payload, {})
	end
end

function M.is_avaliable()
	if push and user_data.options.push_checker then
		return true
	else
		return false
	end
end

function M.register_key(time)
	register(time, N_KEYS)
end

function M.register_6_h(time)
	time = time or 60*60*6
	register(time, N_SIX_HOURS)
end

function M.register_24_h(time)
	time = time or 60*60*24
	register(time, N_24_HOUSR)
end

function M.is_need_to_register()
	local is_pushes_on = user_data.options.push_checker
	if is_pushes_on ~= nil then return false end
	local push_data = data.BALANCE.CONST.push_notif
	if get_data.total_levels() >= push_data then
		user_data.options.push_checker = true
		save.options()
		return true
	end
	return false
end

local function push_listener(self, payload, origin)
	-- The payload arrives here.
end

function M.init()
	local is_ios = sys.get_sys_info().system_name == "iPhone OS"
	local al_types = is_ios and {push.NOTIFICATION_BADGE, push.NOTIFICATION_SOUND, push.NOTIFICATION_ALERT} or nil
	push.register(al_types, function(self, token, error)
		if token then
			-- NOTE: %02x to pad byte with leading zero
			local token_string = ""
			if is_ios then
				for i = 1,#token do
					token_string = token_string .. string.format("%02x", string.byte(token, i))
				end
			else 
				token_string = token
			end
			-- use token_string if you need it.
		else
			-- Push registration failed.
			print(error.error)
		end
	end)
end

function M.reg()
	if M.is_avaliable() then
		push.set_listener(push_listener)
	end
	path = msg.url()
end

return M
