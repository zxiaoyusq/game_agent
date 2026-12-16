components {
  id: "particle_fx"
  component: "/sources/game/particles/rockets/fly_rocket.particlefx"
  position {
    x: 0.0
    y: 0.0
    z: 0.0
  }
  rotation {
    x: 0.0
    y: 0.0
    z: 0.0
    w: 1.0
  }
  scale {
    x: 1.0
    y: 1.0
    z: 1.0
  }
}
components {
  id: "paticle"
  component: "/modules/particle.script"
  position {
    x: 0.0
    y: 0.0
    z: 0.0
  }
  rotation {
    x: 0.0
    y: 0.0
    z: 0.0
    w: 1.0
  }
  properties {
    id: "need_to_remove"
    value: "0.0"
    type: PROPERTY_TYPE_NUMBER
  }
  scale {
    x: 1.0
    y: 1.0
    z: 1.0
  }
}
