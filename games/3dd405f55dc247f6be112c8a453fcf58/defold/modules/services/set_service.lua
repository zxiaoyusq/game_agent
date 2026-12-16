local service = require("modules.services.service")

local M = {}

---Register current service
function M.init()
    local poki_service = require("modules.poki.poki_service")
    service.set_service(poki_service)
end

return M