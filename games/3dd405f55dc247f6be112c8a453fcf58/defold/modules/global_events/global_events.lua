local listener = require("ludobits.m.listener")

local L = listener.create()

L.FIRST_START = hash("FIRST_START")
L.GAMEPLAY_START = hash("GAMEPLAY_START")
L.GAMEPLAY_STOP = hash("GAMEPLAY_STOP")

local is_started = false

function L.register(message)
    L.add(msg.url(), message)
end

---Trigger GAMEPLAY_START event
function L.gameplay_start()
    if not is_started then
        is_started = true
        L.trigger(L.GAMEPLAY_START)
    end
end

---Trigger GAMEPLAY_STOP event
function L.gameplay_stop()
    if is_started then
        is_started = false
        L.trigger(L.GAMEPLAY_STOP)
    end
end

return L
