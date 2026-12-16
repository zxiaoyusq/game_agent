// WebGL 仅登记实际 draw 的着色器采样纹理。单纯预热、上传或绑定未使用的纹理均不算绘制。
function watchWebGL() {
  const rendered = new WeakMap()
  const sources = new WeakMap()
  const samplers = new WeakMap()
  const update = (proto, method, after) => {
    const original = proto[method]
    if (!original) return
    proto[method] = function (...args) {
      const value = original.apply(this, args)
      after(this, args)
      return value
    }
  }
  for (const proto of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]) {
    for (const method of ['texImage2D', 'texSubImage2D']) {
      update(proto, method, (gl, args) => {
        if (args[0] !== gl.TEXTURE_2D || args[1] !== 0) return
        const image = args.at(-1)
        const url = image?.currentSrc || image?.src
        const texture = gl.getParameter(gl.TEXTURE_BINDING_2D)
        if (!texture) return
        if (method === 'texImage2D') sources.delete(texture)
        if (url) {
          if (!sources.has(texture)) sources.set(texture, new Set())
          sources.get(texture).add(url)
        }
      })
    }
    // 仅在着色器链接后的首次绘制解析采样器，不将绑定但与当前着色器无关的贴图记入证据。
    update(proto, 'linkProgram', (_, [program]) => samplers.delete(program))
    for (const method of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
      update(proto, method, (gl, args) => {
        const count = method.includes('Arrays') ? args[2] : args[1]
        if (count <= 0 || (method.endsWith('Instanced') && !args.at(-1)) ||
            gl.getParameter(gl.FRAMEBUFFER_BINDING)) return
        const program = gl.getParameter(gl.CURRENT_PROGRAM)
        if (!program) return
        if (!samplers.has(program)) {
          const locations = []
          const size = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS)
          for (let index = 0; index < size; index++) {
            const uniform = gl.getActiveUniform(program, index)
            if (uniform?.type === gl.SAMPLER_2D) locations.push(gl.getUniformLocation(program, uniform.name))
          }
          samplers.set(program, locations)
        }
        const active = gl.getParameter(gl.ACTIVE_TEXTURE)
        for (const location of samplers.get(program)) {
          if (!location) continue
          const unit = gl.TEXTURE0 + gl.getUniform(program, location)
          if (unit !== active) gl.activeTexture(unit)
          const texture = gl.getParameter(gl.TEXTURE_BINDING_2D)
          if (unit !== active) gl.activeTexture(active)
          const urls = sources.get(texture)
          if (!urls) continue
          if (!rendered.has(gl.canvas)) rendered.set(gl.canvas, new Set())
          for (const url of urls) rendered.get(gl.canvas).add(url)
        }
      })
    }
  }
  window.__readWebGLImages = canvas => rendered.get(canvas) || []
}

// 在恢复后的入口观察图片绘制。网络加载与可见画布绘制分开记录，不能用资源预热充当换皮证据。
export async function watchRecoveryImages(page, origin, { webgl = false } = {}) {
  const received = new Set()
  page.on('response', response => {
    const url = new URL(response.url())
    if (response.ok() && url.origin === origin) {
      try { received.add(decodeURIComponent(url.pathname.slice(1))) }
      catch { /* 无法解析的请求不能作为工程内文件的证据。 */ }
    }
  })
  if (webgl) await page.addInitScript(watchWebGL)
  await page.addInitScript(() => {
    // 只观察有本地图片 URL 的 drawImage，不改变参数、像素或游戏状态。
    const rendered = new WeakMap()
    const previous = CanvasRenderingContext2D.prototype.drawImage
    CanvasRenderingContext2D.prototype.drawImage = function (image, ...args) {
      const result = previous.call(this, image, ...args)
      const url = image.currentSrc || image.src
      const source = url ? [url] : rendered.get(image)
      if (source) {
        let target = rendered.get(this.canvas)
        if (!target) rendered.set(this.canvas, target = new Set())
        for (const item of source) target.add(item)
      }
      return result
    }
    window.__readRecoveryImages = () => {
      const urls = new Set(), textures = new Set()
      for (const element of document.querySelectorAll('*')) {
        const rect = element.getBoundingClientRect()
        if (rect.width < 1 || rect.height < 1 || rect.bottom <= 0 || rect.right <= 0 ||
            rect.top >= innerHeight || rect.left >= innerWidth) continue
        // 祖先节点整体透明或隐藏时，即使子画布本身不透明，也不能算有效画面。
        if (!element.checkVisibility({checkOpacity: true, checkVisibilityCSS: true})) continue
        const style = getComputedStyle(element)
        for (const item of rendered.get(element) || []) urls.add(item)
        for (const item of window.__readWebGLImages?.(element) || []) textures.add(item)
        if (element instanceof HTMLImageElement && element.complete && element.naturalWidth) urls.add(element.currentSrc)
        for (const match of style.backgroundImage.matchAll(/url\("([^"]+)"\)/g)) urls.add(match[1])
      }
      const local = values => [...values].filter(item => item.startsWith(location.origin + '/'))
      return { images: local(urls), textures: local(textures) }
    }
  })
  // 同一视口刷新后仍可核对操作前已看到的棋盘与素材，视口之间保持隔离。
  const drawn = new Set(), webglDrawn = new Set()
  const file = item => decodeURIComponent(new URL(item).pathname.slice(1))
  return async () => {
    const { images, textures } = await page.evaluate(() => window.__readRecoveryImages())
    for (const item of images) drawn.add(file(item))
    for (const item of textures) {
      webglDrawn.add(file(item))
      drawn.add(file(item))
    }
    return { received: [...received], drawn: [...drawn], ...(webgl && {webglDrawn: [...webglDrawn]}) }
  }
}
