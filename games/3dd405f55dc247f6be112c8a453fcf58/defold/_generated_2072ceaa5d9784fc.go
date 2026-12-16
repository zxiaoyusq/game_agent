components {
  id: "screen"
  component: "/monarch/screen_proxy.script"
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
    id: "screen_id"
    value: "game"
    type: PROPERTY_TYPE_HASH
  }
  properties {
    id: "transition_url"
    value: "game:/ui#top_bar"
    type: PROPERTY_TYPE_URL
  }
  properties {
    id: "focus_url"
    value: "game:/init_obj#entry_point"
    type: PROPERTY_TYPE_URL
  }
  scale {
    x: 1.0
    y: 1.0
    z: 1.0
  }
}
components {
  id: "collectionproxy"
  component: "/_generated_97af101942eedb08.collectionproxy"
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
