local M = {}

local cfg = require "modules.onet.config"
local ui_animate = require "modules.ui.ui_animate"
local data = require "modules.data"

local SCHEME = {
  star = "star_",
  shadow = "shadow_",
  body = "star_body_",
  icon = "icon_prize_",
  back_fx = "back_fx_",
  show_fx = "show_fx_",
  fly_star = "fly_star_"
}

M.STARS_COUNT = 3

function M.init(self)
  self.pp_stars = {}
  local star
  for i = 1, M.STARS_COUNT do
    star = {}
    star.star = gui.get_node(SCHEME.star..i)
    star.shadow = gui.get_node(SCHEME.shadow..i)
    star.body = self.ui_factory:new_image(SCHEME.body..i, cfg.POPUP_STARS, 1)
    star.icon = self.ui_factory:new_image(SCHEME.icon..i, cfg.POPUP_STARS_ICONS[i], 1)
    star.back_fx = gui.get_node(SCHEME.back_fx..i)
    star.show_fx = gui.get_node(SCHEME.show_fx..i)
    star.fly_star = gui.get_node(SCHEME.fly_star..i)
    star.fly_to = gui.get_position(star.star)
    self.pp_stars[i] = star
  end
end

function M.show(self, num, cb)
  local star = self.pp_stars[num]
  ui_animate.scale_to(self, star.star, cfg.END_LEVEL_STAR_SCALE,
    function()
      star.body:set_to(2)
      star.icon:set_to(2)
      gui.play_particlefx(star.back_fx)
      gui.play_particlefx(star.show_fx)
      ui_animate.scale_to(self, star.star, ui_animate.V3_ONE,
        function()
          if cb then cb() end
        end,
        nil, nil, gui.EASING_OUTSINE
      )
    end,
    nil, nil, gui.EASING_INSINE
  )
end

function M.fly_star(self, num, cb)
  local star = self.pp_stars[num]
  gui.set_position(star.fly_star, star.fly_from)
  ui_animate.fly_to(self, star.fly_star, star.fly_to, cfg.TOP_BAR_STAR_FLY_SPEED,
    function()
      ui_animate.bounce(self, star.fly_star, ui_animate.V3_ZERO,
        function()
          gui.set_enabled(star.fly_star, false)
          if cb then cb() end
        end,
        nil, gui.EASING_INBACK, gui.PLAYBACK_ONCE_FORWARD
      )
    end,
    nil, gui.EASING_OUTCIRC
  )
end

function M.hide_particles(self)
  local star
  for i = 1, M.STARS_COUNT do
    star = self.pp_stars[i]
    gui.stop_particlefx(star.back_fx)
    gui.stop_particlefx(star.show_fx)
    ui_animate.alpha(self, star.back_fx, 0, nil, data.CFG.SCR_TRANSITION_TIME / 2)
    ui_animate.alpha(self, star.show_fx, 0, nil, data.CFG.SCR_TRANSITION_TIME / 2)
  end
end

return M
