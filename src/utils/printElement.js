export default async function printElement(element, title, css) {
  if (!element) throw new Error('Chưa có nội dung để in.')
  const frame = document.createElement('iframe')
  frame.title = 'Bản in phiếu thanh toán'
  frame.setAttribute('sandbox', 'allow-same-origin allow-modals')
  Object.assign(frame.style, { position: 'fixed', width: '1px', height: '1px', right: '0', bottom: '0', border: '0', opacity: '0' })
  document.body.appendChild(frame)
  try {
    const target = frame.contentDocument
    target.open(); target.write('<!doctype html><html lang="vi"><head><meta charset="utf-8"></head><body></body></html>'); target.close()
    target.title = title
    const style = target.createElement('style'); style.textContent = css; target.head.appendChild(style)
    target.body.appendChild(element.cloneNode(true))
    await target.fonts?.ready
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    const cleanup = () => frame.remove()
    frame.contentWindow.addEventListener('afterprint', cleanup, { once: true })
    frame.contentWindow.focus(); frame.contentWindow.print()
    setTimeout(cleanup, 300000)
  } catch (error) { frame.remove(); throw error }
}
