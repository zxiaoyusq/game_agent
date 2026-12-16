// DOM 按钮可同时由触摸、鼠标和键盘操作，清理时随 overlay 一并移除。
export function button(overlay, text, onClick) {
  const control = document.createElement('button')
  control.type = 'button'
  control.textContent = text
  control.addEventListener('click', onClick)
  overlay.append(control)
  return control
}
