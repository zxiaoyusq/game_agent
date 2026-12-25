// 仅供隔离浏览器校验着色器的主画布与旁路画布，使用纯色测试纹理。
async function drawImages(gl, names) {
  const program = gl.createProgram()
  function shader(type, code) {
    const value = gl.createShader(type)
    gl.shaderSource(value, '#version 300 es\n' + code)
    gl.compileShader(value)
    gl.attachShader(program, value)
  }
  shader(gl.VERTEX_SHADER, 'void main(){gl_Position=vec4(float(gl_VertexID==1)*4.-1.,float(gl_VertexID==2)*4.-1.,0.,1.);}')
  shader(gl.FRAGMENT_SHADER, 'precision highp float;uniform sampler2D tex;out vec4 color;void main(){color=texture(tex,vec2(.5));}')
  gl.linkProgram(program)
  gl.useProgram(program)
  const textures = {}
  for (const name of names) {
    const image = new Image()
    image.src = name + '.svg?example'
    await image.decode()
    textures[name] = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, textures[name])
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST)
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image)
  }
  return name => {
    gl.bindTexture(gl.TEXTURE_2D, textures[name])
    gl.drawArrays(gl.TRIANGLES,0,3)
  }
}
const other = document.createElement('canvas')
other.style.cssText='position:fixed;top:0;left:0;width:80px;height:80px'
document.body.append(other)
const drawOther = await drawImages(other.getContext('webgl2'), ['other'])
const draw = await drawImages(gl, ['start','play','hidden'])
draw('start')
canvas.addEventListener('pointerdown', () => {
  drawOther('other')
  canvas.style.opacity = 0
  draw('hidden')
  canvas.style.opacity = 1
})
