import { requestJson } from './http.js'

export default function initVideoViews() {
  const player = document.querySelector('video[data-view-url]')
  const counter = document.querySelector('[data-view-count]')
  if (!player || !counter) return
  let recorded = false
  let busy = false
  player.addEventListener('playing', async () => {
    if (recorded || busy) return
    busy = true
    try {
      const result = await requestJson(player.dataset.viewUrl, {}, player.dataset.viewCsrf)
      counter.textContent = result.label
      recorded = true
    } catch {
      recorded = false
    } finally {
      busy = false
    }
  })
}
