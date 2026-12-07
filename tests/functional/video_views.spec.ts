import User from '#models/user'
import Video from '#models/video'
import { setupTestDatabase } from '#tests/helpers/database'
import env from '#start/env'
import { test } from '@japa/runner'

test.group('Video view counts', (group) => {
  group.setup(() => setupTestDatabase('video_views_test'))

  test('counts public videos once per browser cookie and accepts another visitor', async ({
    assert,
  }) => {
    const user = await User.create({
      fullName: 'View Test',
      email: 'views@example.test',
      password: 'views-test-password',
      role: 'user',
    })
    const video = await user.related('videos').create({
      title: 'View Test',
      status: 'ready',
      blobName: 'test.mp4',
      originalFilename: 'test.mp4',
      contentType: 'video/mp4',
      sizeBytes: 10,
    })
    const cookies = new Map<string, string>()
    const origin = `http://${env.get('HOST')}:${env.get('PORT')}`
    async function request(path: string, options: RequestInit = {}) {
      const response = await fetch(`${origin}${path}`, {
        ...options,
        redirect: 'manual',
        headers: {
          Accept: 'application/json',
          ...options.headers,
          Cookie: [...cookies].map(([key, value]) => `${key}=${value}`).join('; '),
        },
      })
      for (const header of response.headers.getSetCookie()) {
        const pair = header.split(';')[0]
        const index = pair.indexOf('=')
        cookies.set(pair.slice(0, index), pair.slice(index + 1))
      }
      return response
    }
    const home = await request('/', { headers: { Accept: 'text/html' } })
    const html = await home.text()
    const csrf = html.match(/name=['"]_csrf['"][^>]*value=['"]([^'"]+)['"]/)![1]
    await video.refresh()
    assert.equal(video.viewsCount, 0)
    const view = () =>
      request(`/videos/${video.id}/views`, { method: 'POST', headers: { 'X-CSRF-TOKEN': csrf } })
    const first = await view()
    assert.equal(first.status, 200)
    assert.deepEqual(await first.json(), { count: 1, label: '1 visualização' })
    const cookie = first.headers
      .getSetCookie()
      .find((header) => header.startsWith(`video_view_v2_${video.id}=`))!
    assert.match(cookie, /Max-Age=300/i)
    assert.include(cookie, 'HttpOnly')
    const again = await view()
    const againData = await again.json()
    assert.equal(againData.count, 1)
    cookies.delete(`video_view_v2_${video.id}`)
    const another = await view()
    const anotherData = await another.json()
    assert.equal(anotherData.count, 2)
    await request('/language', {
      method: 'POST',
      body: new URLSearchParams({ locale: 'en', _csrf: csrf, returnTo: '/' }),
    })
    const english = await view()
    const englishData = await english.json()
    assert.equal(englishData.label, '2 views')
    video.status = 'pending'
    await video.save()
    const pending = await view()
    assert.equal(pending.status, 404)
    await video.refresh()
    assert.equal(video.viewsCount, 2)
    await video.delete()
    const missing = await view()
    assert.equal(missing.status, 404)
    assert.isNull(await Video.find(video.id))
  })
})
