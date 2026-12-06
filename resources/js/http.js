function message(name) {
  return document.querySelector(`meta[name="luka-http-${name}"]`)?.content
}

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

  if (response.redirected || response.status === 401) {
    throw new Error(message('expired'))
  }

  const data = await response.json().catch(() => ({}))

  if (!response.ok) {
    const validationMessage = Array.isArray(data.errors)
      ? data.errors.map((error) => error.message).join(' ')
      : null

    throw new Error(
      validationMessage || data.message || message('error')?.replace('STATUS', String(response.status))
    )
  }

  return data
}
