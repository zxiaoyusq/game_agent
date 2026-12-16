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
    value: "rewarded_video"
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
    value: "rewarded_video:/menu#menu"
    type: PROPERTY_TYPE_URL
  }
  properties {
    id: "focus_url"
    value: "rewarded_video:/menu#menu"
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
  component: "/_generated_3fdddb0a15054f6d.collectionproxy"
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
