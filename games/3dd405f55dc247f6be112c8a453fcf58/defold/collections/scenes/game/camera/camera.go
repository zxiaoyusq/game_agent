components {
  id: "camera"
  component: "/collections/scenes/game/camera/camera.camera"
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
  id: "script"
  component: "/collections/scenes/game/camera/camera.script"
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
    id: "camera"
    value: "#camera"
    type: PROPERTY_TYPE_URL
  }
  scale {
    x: 1.0
    y: 1.0
    z: 1.0
  }
}
