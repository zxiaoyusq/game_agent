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
    value: "tutorial_tips"
    type: PROPERTY_TYPE_HASH
  }
  properties {
    id: "popup"
    value: "true"
    type: PROPERTY_TYPE_BOOLEAN
  }
  properties {
    id: "popup_on_popup"
    value: "true"
    type: PROPERTY_TYPE_BOOLEAN
  }
  properties {
    id: "transition_url"
    value: "tutorial_tips:/menu#menu"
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
  component: "/_generated_fc8decf8ae604bcb.collectionproxy"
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
