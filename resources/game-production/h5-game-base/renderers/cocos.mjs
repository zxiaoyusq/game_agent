import * as cc from '../../vendor/cocos/cc.js'

// 独立 Web 引擎没有 Creator 资源数据库。启动后按官方 2D Shader 名称注册材质。
async function boot(width, height) {
  const response = await fetch('./vendor/cocos/effects.json')
  if (!response.ok) throw new Error('无法加载本地 Cocos 材质')
  const effects = await response.json()
  cc.game.on(cc.Game.EVENT_POST_SUBSYSTEM_INIT, () => {
    for (const data of effects) Object.assign(new cc.EffectAsset(), data).onLoaded()
    for (const [name, effectName, defines] of [
      ['ui-graphics-material', 'builtin-graphics', {}],
      ['ui-base-material', 'builtin-sprite', {USE_TEXTURE:false}],
      ['ui-sprite-material', 'builtin-sprite', {USE_TEXTURE:true}],
      ['ui-sprite-alpha-sep-material', 'builtin-sprite', {USE_TEXTURE:true}],
    ]) {
      const material = new cc.Material()
      material._uuid = name
      material.initialize({effectName, defines})
      cc.builtinResMgr.addAsset(name, material)
    }
  })
  await cc.game.init({
    debugMode: cc.DebugMode.WARN,
    overrideSettings: {
      rendering: {renderMode: 0, customPipeline: false},
      screen: {designResolution: {width, height, policy: cc.ResolutionPolicy.SHOW_ALL}, frameRate: 60},
      splashScreen: {totalTime: 0}, profiling: {showFPS: false},
    },
  })
  cc.game.run()
  // 保留源纹理和图集矩形的对应关系，便于在真实 WebGL draw 时核对局内资源。
  cc.dynamicAtlasManager.enabled = false
}

function node(name, parent) {
  const child = new cc.Node(name)
  child.layer = cc.Layers.Enum.UI_2D
  child.addComponent(cc.UITransform)
  parent.addChild(child)
  return child
}

export async function mount(canvas, {width, height, background}) {
  await boot(width, height)
  if (canvas !== cc.game.canvas) throw new Error('引擎画布与工程入口不一致')
  const scene = new cc.Scene('H5')
  const cameraNode = node('界面相机', scene)
  cameraNode.setPosition(0, 0, 1000)
  const camera = cameraNode.addComponent(cc.Camera)
  camera.projection = cc.Camera.ProjectionType.ORTHO
  camera.orthoHeight = height / 2
  camera.near = .1
  camera.far = 2000
  camera.visibility = cc.Layers.Enum.UI_2D
  camera.clearFlags = cc.Camera.ClearFlag.SOLID_COLOR
  const color = new cc.Color()
  cc.Color.fromHEX(color, background)
  camera.clearColor = color
  const root = node('画布', scene)
  root.getComponent(cc.UITransform).setContentSize(width, height)
  root.addComponent(cc.Canvas).cameraComponent = camera
  cc.view.setDesignResolutionSize(width, height, cc.ResolutionPolicy.SHOW_ALL)
  cc.view.resizeWithBrowserSize(true)
  cc.director.runSceneImmediate(scene)

  // 同一资源的不同帧共享一张 GPU 纹理，重开时统一释放。
  const textures = new Map(), frames = new Map()
  function resolveFrame(frame) {
    if (!textures.has(frame.image)) {
      const texture = new cc.Texture2D()
      texture.image = new cc.ImageAsset(frame.image)
      textures.set(frame.image, texture)
    }
    if (!frames.has(frame)) {
      const item = new cc.SpriteFrame()
      item.texture = textures.get(frame.image)
      item.rect = new cc.Rect(frame.x, frame.y, frame.width, frame.height)
      frames.set(frame, item)
    }
    return frames.get(frame)
  }
  return {
    cc, root, scene,
    sprite(frame, x, y, w = frame.width, h = frame.height) {
      const child = node('精灵', root)
      const sprite = child.addComponent(cc.Sprite)
      sprite.sizeMode = cc.Sprite.SizeMode.CUSTOM
      sprite.spriteFrame = resolveFrame(frame)
      const size = child.getComponent(cc.UITransform)
      size.setContentSize(w, h)
      child.setPosition(x - width / 2, height / 2 - y)
      const alpha = child.addComponent(cc.UIOpacity)
      return {
        node: child,
        get frame() { return frame },
        set frame(value) { frame = value; sprite.spriteFrame = resolveFrame(value) },
        get x() { return child.position.x + width / 2 },
        set x(value) { child.setPosition(value - width / 2, child.position.y) },
        get y() { return height / 2 - child.position.y },
        set y(value) { child.setPosition(child.position.x, height / 2 - value) },
        get width() { return size.width },
        set width(value) { size.width = value },
        get height() { return size.height },
        set height(value) { size.height = value },
        get opacity() { return alpha.opacity / 255 },
        set opacity(value) { alpha.opacity = Math.round(value * 255) },
        destroy: () => child.destroy(),
      }
    },
    render() { /* Cocos 由 Director 驱动节点渲染。 */ },
    pause(paused) { if (paused) cc.director.pause(); else cc.director.resume() },
    clear() {
      for (const child of [...root.children]) child.destroy()
      for (const item of frames.values()) item.destroy()
      for (const texture of textures.values()) texture.destroy()
      frames.clear()
      textures.clear()
    },
  }
}
