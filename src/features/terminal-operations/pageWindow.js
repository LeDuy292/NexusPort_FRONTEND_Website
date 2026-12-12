export function pageWindow(total, size, page) {
  const pages = Math.max(1, Math.ceil(total / size))
  const current = Math.max(1, Math.min(page, pages))
  const start = (current - 1) * size
  return { current, pages, start, end: Math.min(total, start + size) }
}
