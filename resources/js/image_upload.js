import { requestJson } from './http.js'

export function validateImage(file, message) {
  if (
    !file ||
    !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
    file.size <= 0 ||
    file.size > 5_000_000
  ) {
    throw new Error(message)
  }
}

export async function uploadImage(url, file, csrf, message) {
  validateImage(file, message)
  const data = new FormData()
  data.append('image', file)
  return requestJson(url, data, csrf)
}

export default function initImageUpload() {
  const previews = new WeakMap()
  document.addEventListener('change', (event) => {
    const input = event.target
    if (!(input instanceof HTMLInputElement) || !input.matches('[data-image-input]')) return
    const picker = input.closest('[data-image-picker]')
    const preview = picker.querySelector('[data-image-preview]')
    if (previews.has(input)) URL.revokeObjectURL(previews.get(input))
    const file = input.files[0]
    preview.hidden = !file
    input.setCustomValidity('')
    if (!file) return
    try {
      validateImage(file, input.dataset.invalid)
      const url = URL.createObjectURL(file)
      previews.set(input, url)
      preview.src = url
    } catch (error) {
      preview.hidden = true
      input.setCustomValidity(error.message)
      input.reportValidity()
    }
  })

  document.addEventListener('submit', async (event) => {
    const form = event.target
    if (!(form instanceof HTMLFormElement) || !form.matches('[data-image-form]')) return
    event.preventDefault()
    if (form.dataset.busy === 'true') return
    const remove = event.submitter?.value === 'remove'
    const status = form.querySelector('[data-image-status]')
    const input = form.querySelector('[data-image-input]')
    const buttons = [...form.querySelectorAll('button')]
    input.disabled = true
    form.dataset.busy = 'true'
    form.setAttribute('aria-busy', 'true')
    buttons.forEach((button) => {
      button.disabled = true
    })
    status.textContent = form.dataset.saving
    try {
      const csrf = form.querySelector('[name="_csrf"]').value
      const url = form.getAttribute('action')
      const result = remove
        ? await requestJson(url, {}, csrf, 'DELETE')
        : await uploadImage(url, input.files[0], csrf, input.dataset.invalid)
      status.textContent = result.message
      if (result.kind === 'avatar') {
        window.dispatchEvent(new CustomEvent('avatar-updated', { detail: result }))
      } else {
        document.querySelectorAll(`[data-thumbnail-video="${result.id}"]`).forEach((element) => {
          if (element instanceof HTMLVideoElement) {
            if (result.imageUrl) element.poster = result.imageUrl
            else element.removeAttribute('poster')
          } else {
            if (result.imageUrl) element.src = result.imageUrl
            else element.removeAttribute('src')
            element.hidden = !result.imageUrl
          }
        })
      }
      input.value = ''
      input.setCustomValidity('')
      const preview = form.querySelector('[data-image-preview]')
      preview.hidden = true
      if (previews.has(input)) {
        URL.revokeObjectURL(previews.get(input))
        previews.delete(input)
      }
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : form.dataset.error
    } finally {
      input.disabled = false
      form.dataset.busy = 'false'
      form.setAttribute('aria-busy', 'false')
      buttons.forEach((button) => {
        button.disabled = false
      })
    }
  })
}
