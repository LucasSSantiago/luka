import User from '#models/user'
import { setupTestDatabase } from '#tests/helpers/database'
import env from '#start/env'
import db from '@adonisjs/lucid/services/db'
import { test } from '@japa/runner'

test.group('Remember me', (group) => {
  group.setup(() => setupTestDatabase('remember_me_test'))

  for (const remember of [false, true]) {
    test(`restores authentication only when remember me is ${remember}`, async ({ assert }) => {
      const user = await User.create({
        fullName: 'Remember Test',
        email: `remember-${remember}@example.test`,
        password: 'remember-test-password',
        role: 'user',
      })
      const cookies = new Map<string, string>()
      const origin = `http://${env.get('HOST')}:${env.get('PORT')}`
      async function request(path: string, options: RequestInit = {}) {
        const response = await fetch(`${origin}${path}`, {
          ...options,
          redirect: 'manual',
          headers: {
            ...options.headers,
            Cookie: Array.from(cookies, ([name, value]) => `${name}=${value}`).join('; '),
          },
        })
        for (const cookie of response.headers.getSetCookie()) {
          const pair = cookie.split(';')[0]
          const separator = pair.indexOf('=')
          cookies.set(pair.slice(0, separator), pair.slice(separator + 1))
        }
        return response
      }
      const login = await request('/login')
      const html = await login.text()
      const csrf = html.match(/name=['"]_csrf['"][^>]*value=['"]([^'"]+)['"]/)?.[1]
      assert.isString(csrf)
      const data = new URLSearchParams({
        email: user.email,
        password: 'remember-test-password',
        _csrf: csrf!,
        ...(remember ? { rememberMe: '1' } : {}),
      })
      const loggedIn = await request('/login', { method: 'POST', body: data })
      assert.equal(loggedIn.status, 302)
      assert.equal(loggedIn.headers.get('location'), '/')
      assert.lengthOf(await User.rememberMeTokens.all(user), remember ? 1 : 0)
      if (remember) {
        const tokenCookie = loggedIn.headers
          .getSetCookie()
          .find((cookie) => cookie.startsWith('remember_web='))
        assert.include(tokenCookie!, 'HttpOnly')
        assert.match(tokenCookie!, /Max-Age=2592000/i)
      }
      for (const key of cookies.keys()) {
        if (!key.startsWith('remember_web')) cookies.delete(key)
      }
      const restored = await request('/perfil')
      assert.equal(restored.status, remember ? 200 : 302)
      if (remember) {
        const profileHtml = await restored.text()
        const logoutCsrf = profileHtml.match(/name=['"]_csrf['"][^>]*value=['"]([^'"]+)['"]/)?.[1]
        assert.isString(logoutCsrf)
        const logout = await request('/logout', {
          method: 'POST',
          body: new URLSearchParams({ _csrf: logoutCsrf! }),
        })
        assert.equal(logout.status, 302)
        assert.lengthOf(await User.rememberMeTokens.all(user), 0)
        const afterLogout = await request('/perfil')
        assert.equal(afterLogout.status, 302)
      }
      await user.delete()
      const remaining = await db.from('remember_me_tokens').count('* as total').first()
      assert.equal(Number(remaining.total), 0)
    })
  }
})
