export async function requestJson(url, payload, csrfToken, method = 'POST') {
  const response = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: {
      'Accept': 'application/json',
      'Content-Type': 'application/json',
      'X-CSRF-TOKEN': csrfToken,
    },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  })

  if (response.redirected) {
    throw new Error('Sua sessão pode ter expirado. Entre novamente.')
  }

  const data = await response.json().catch(() => ({}))

  if (!response.ok) {
    const validationMessage = Array.isArray(data.errors)
      ? data.errors.map((error) => error.message).join(' ')
      : null

    throw new Error(
      validationMessage || data.message || `A solicitação falhou (HTTP ${response.status}).`
    )
  }

  return data
}
