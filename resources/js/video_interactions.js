export default function initVideoInteractions() {
  const section = document.querySelector('[data-video-interactions]')
  if (!section) return

  const content = section.querySelector('[data-interaction-content]')
  const message = section.querySelector('[data-interaction-message]')
  let busy = false

  section.addEventListener('submit', async (event) => {
    const form = event.target
    const action = form.dataset.interaction
    if (!action) return

    event.preventDefault()
    if (busy) return

    const buttons = [...content.querySelectorAll('button[type="submit"]:enabled')]
    const field = content.querySelector('textarea')
    const payload = new URLSearchParams(new FormData(form))
    const page = new URLSearchParams(window.location.search).get('page')
    if (page && action !== 'comment') payload.set('page', page)
    busy = true
    section.setAttribute('aria-busy', 'true')
    buttons.forEach((button) => (button.disabled = true))
    message.textContent = 'Salvando…'

    try {
      const response = await fetch(form.action, {
        method: form.method,
        headers: { Accept: 'application/json' },
        credentials: 'same-origin',
        body: payload,
      })

      if (response.redirected || response.status === 401) {
        throw new Error('Sua sessão expirou. Entre novamente.')
      }

      const result = await response.json().catch(() => ({}))
      if (!response.ok || typeof result.html !== 'string') {
        throw new Error(
          result.errors?.[0]?.message ||
            (response.status === 422
              ? 'Confira o comentário enviado.'
              : 'Não foi possível salvar a interação.')
        )
      }

      const draft = field?.value
      content.innerHTML = result.html
      if (page && action === 'comment') {
        const url = new URL(window.location.href)
        url.searchParams.delete('page')
        window.history.replaceState(window.history.state, '', url)
      }
      const newField = content.querySelector('textarea')
      if (
        newField &&
        draft !== undefined &&
        (action !== 'comment' || draft !== payload.get('body'))
      ) {
        newField.value = draft
      }
      if (action === 'like') content.querySelector('[data-interaction="like"] button')?.focus()
      else newField?.focus()

      message.textContent = {
        like: 'Curtidas atualizadas.',
        comment: 'Comentário publicado.',
        delete: 'Comentário excluído.',
      }[action]
    } catch (error) {
      message.textContent = error.message
    } finally {
      buttons.forEach((button) => (button.disabled = false))
      section.removeAttribute('aria-busy')
      busy = false
    }
  })
}
