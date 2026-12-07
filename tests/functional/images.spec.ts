import User from '#models/user'
import AzureBlobService from '#services/azure_blob_service'
import ImageService, { InvalidImageError } from '#services/image_service'
import { setupTestDatabase } from '#tests/helpers/database'
import env from '#start/env'
import { test } from '@japa/runner'
import sharp from 'sharp'
import { BlobServiceClient } from '@azure/storage-blob'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

async function statusOf(request: Promise<Response>) {
  const response = await request
  return response.status
}

const generateReadUrl = AzureBlobService.prototype.generateReadUrl

test.group('Profile photos and video thumbnails', (group) => {
  const stored = new Map<string, Buffer>()
  const deleted: string[] = []
  let failUpload = false
  let failDelete = false

  group.setup(async () => {
    const cleanup = await setupTestDatabase('images_test')
    const upload = AzureBlobService.prototype.uploadImage
    const remove = AzureBlobService.prototype.deleteBlob
    const read = AzureBlobService.prototype.generateReadUrl
    AzureBlobService.prototype.uploadImage = async (name, image) => {
      if (failUpload) throw new Error('Storage unavailable')
      stored.set(name, image)
    }
    AzureBlobService.prototype.deleteBlob = async (name) => {
      if (failDelete) throw new Error('Storage unavailable')
      deleted.push(name)
      stored.delete(name)
    }
    AzureBlobService.prototype.generateReadUrl = async () => 'https://example.test/image.webp'
    return async () => {
      AzureBlobService.prototype.uploadImage = upload
      AzureBlobService.prototype.deleteBlob = remove
      AzureBlobService.prototype.generateReadUrl = read
      await cleanup()
    }
  })

  test('reuses the delegation key while keeping read URLs valid for two hours', async ({
    assert,
  }) => {
    const original = BlobServiceClient.prototype.getUserDelegationKey
    let requests = 0
    BlobServiceClient.prototype.getUserDelegationKey = async (startsOn, expiresOn) => {
      if (!(startsOn instanceof Date) || !(expiresOn instanceof Date))
        throw new Error('Expected date arguments')
      requests++
      return {
        signedObjectId: '00000000-0000-0000-0000-000000000001',
        signedTenantId: '00000000-0000-0000-0000-000000000002',
        signedStartsOn: startsOn,
        signedExpiresOn: expiresOn,
        signedService: 'b',
        signedVersion: '2023-11-03',
        value: Buffer.alloc(32).toString('base64'),
      } as Awaited<ReturnType<typeof original>>
    }
    try {
      const storage = new AzureBlobService()
      for (const name of ['images/avatar/a.webp', 'videos/a.mp4']) {
        const url = new URL(await generateReadUrl.call(storage, name))
        assert.equal(url.searchParams.get('sp'), 'r')
        const duration = new Date(url.searchParams.get('se')!).getTime() - Date.now()
        assert.isAbove(duration, 119 * 60 * 1000)
        assert.isAtMost(duration, 120 * 60 * 1000)
      }
      assert.equal(requests, 1)
    } finally {
      BlobServiceClient.prototype.getUserDelegationKey = original
    }
  })

  test('validates actual image content and normalizes dimensions', async ({ assert }) => {
    const directory = await mkdtemp(join(tmpdir(), 'luka-images-'))
    try {
      const image = join(directory, 'image.png')
      await sharp({ create: { width: 800, height: 600, channels: 3, background: '#8877ee' } })
        .png()
        .toFile(image)
      const service = new ImageService()
      const avatar = await sharp(await service.prepare(image, 'avatar')).metadata()
      const thumbnail = await sharp(await service.prepare(image, 'thumbnail')).metadata()
      assert.deepEqual([avatar.format, avatar.width, avatar.height], ['webp', 512, 512])
      assert.deepEqual([thumbnail.width, thumbnail.height], [1280, 720])
      await writeFile(image, '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>')
      await assert.rejects(() => service.prepare(image, 'avatar'), InvalidImageError)
      await sharp({ create: { width: 5000, height: 5000, channels: 3, background: '#fff' } })
        .png()
        .toFile(image)
      await assert.rejects(() => service.prepare(image, 'avatar'), InvalidImageError)
      await writeFile(image, 'not an image')
      await assert.rejects(() => service.prepare(image, 'avatar'), InvalidImageError)
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  test('uploads, replaces and removes owned images; protects other videos and handles Azure failure', async ({
    assert,
  }) => {
    const owner = await User.create({
      fullName: 'Image Owner',
      email: 'image-owner@example.test',
      password: 'image-test-password',
      role: 'user',
    })
    const other = await User.create({
      fullName: 'Other User',
      email: 'image-other@example.test',
      password: 'image-test-password',
      role: 'user',
    })
    const videoData = {
      title: 'Image Test',
      originalFilename: 'test.mp4',
      contentType: 'video/mp4',
      blobName: 'videos/test.mp4',
      status: 'ready',
      sizeBytes: 10,
    }
    const video = await owner.related('videos').create(videoData)
    const foreignVideo = await other
      .related('videos')
      .create({ ...videoData, blobName: 'videos/other.mp4' })
    const pending = await owner
      .related('videos')
      .create({ ...videoData, blobName: 'videos/pending.mp4', status: 'pending' })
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
        const i = pair.indexOf('=')
        cookies.set(pair.slice(0, i), pair.slice(i + 1))
      }
      return response
    }
    const loginPage = await request('/login', { headers: { Accept: 'text/html' } })
    const loginHtml = await loginPage.text()
    const csrf = loginHtml.match(/name=['"]_csrf['"][^>]*value=['"]([^'"]+)['"]/)![1]
    assert.equal(
      await statusOf(
        request('/perfil/avatar', { method: 'POST', headers: { 'X-CSRF-TOKEN': csrf } })
      ),
      401
    )
    assert.equal(
      await statusOf(
        request('/login', {
          method: 'POST',
          body: new URLSearchParams({
            email: owner.email,
            password: 'image-test-password',
            _csrf: csrf,
          }),
        })
      ),
      302
    )
    const profile = await request('/perfil', { headers: { Accept: 'text/html' } })
    const profileHtml = await profile.text()
    assert.equal(profile.status, 200)
    assert.notInclude(profileHtml, 'translation missing:')
    const token = profileHtml.match(/name=['"]_csrf['"][^>]*value=['"]([^'"]+)['"]/)![1]
    const image = await sharp({
      create: { width: 600, height: 400, channels: 3, background: '#9988ee' },
    })
      .png()
      .toBuffer()
    async function upload(path: string, data: Uint8Array = image) {
      const form = new FormData()
      form.append('image', new Blob([new Uint8Array(data)], { type: 'image/png' }), 'image.png')
      return request(path, { method: 'POST', body: form, headers: { 'X-CSRF-TOKEN': token } })
    }
    assert.equal(await statusOf(upload('/perfil/avatar', Buffer.from('invalid image'))), 422)
    assert.equal(await statusOf(upload(`/videos/${foreignVideo.id}/thumbnail`)), 404)
    assert.equal(await statusOf(upload('/perfil/avatar')), 200)
    await owner.refresh()
    const oldBlob = owner.avatarBlobName!
    assert.isTrue(stored.has(oldBlob))
    assert.equal(await statusOf(request(`/media/avatars/${owner.id}`)), 302)
    const versionedImage = await request(`/media/avatars/${owner.id}?v=image-version`)
    assert.equal(versionedImage.status, 302)
    assert.equal(versionedImage.headers.get('location'), 'https://example.test/image.webp')
    assert.equal(await statusOf(upload('/perfil/avatar')), 200)
    await owner.refresh()
    assert.notEqual(owner.avatarBlobName, oldBlob)
    assert.include(deleted, oldBlob)
    const currentBlob = owner.avatarBlobName
    failDelete = true
    assert.equal(
      await statusOf(
        request('/perfil/avatar', { method: 'DELETE', headers: { 'X-CSRF-TOKEN': token } })
      ),
      503
    )
    failDelete = false
    await owner.refresh()
    assert.equal(owner.avatarBlobName, currentBlob)
    failUpload = true
    assert.equal(await statusOf(upload('/perfil/avatar')), 503)
    failUpload = false
    await owner.refresh()
    assert.equal(owner.avatarBlobName, currentBlob)
    assert.equal(await statusOf(upload(`/videos/${video.id}/thumbnail`)), 200)
    await video.refresh()
    const thumbnailBlob = video.thumbnailBlobName!
    assert.isTrue(stored.has(thumbnailBlob))
    const home = await request('/', { headers: { Accept: 'text/html' } })
    const homeHtml = await home.text()
    assert.include(homeHtml, `/media/thumbnails/${video.id}`)
    assert.include(homeHtml, `/media/avatars/${owner.id}`)
    assert.equal(await statusOf(upload(`/videos/${pending.id}/thumbnail`)), 200)
    assert.equal(await statusOf(request(`/media/thumbnails/${pending.id}`)), 404)
    assert.equal(
      await statusOf(
        request('/perfil/avatar', { method: 'DELETE', headers: { 'X-CSRF-TOKEN': token } })
      ),
      200
    )
    await owner.refresh()
    assert.isNull(owner.avatarBlobName)
    assert.equal(await statusOf(request(`/media/avatars/${owner.id}`)), 404)
    assert.equal(
      await statusOf(
        request(`/videos/${video.id}/thumbnail`, {
          method: 'DELETE',
          headers: { 'X-CSRF-TOKEN': token },
        })
      ),
      200
    )
    await video.refresh()
    assert.isNull(video.thumbnailBlobName)
    assert.include(deleted, thumbnailBlob)
    assert.equal(await statusOf(upload(`/videos/${video.id}/thumbnail`)), 200)
    await video.refresh()
    const finalThumbnail = video.thumbnailBlobName!
    failDelete = true
    assert.equal(
      await statusOf(
        request(`/videos/${video.id}`, {
          method: 'DELETE',
          headers: { 'X-CSRF-TOKEN': token },
        })
      ),
      303
    )
    failDelete = false
    await video.refresh()
    assert.equal(video.thumbnailBlobName, finalThumbnail)
    assert.equal(
      await statusOf(
        request(`/videos/${video.id}`, {
          method: 'DELETE',
          headers: { 'X-CSRF-TOKEN': token },
        })
      ),
      303
    )
    assert.include(deleted, finalThumbnail)
    assert.include(deleted, video.blobName)
    for (const locale of ['pt-BR', 'en']) {
      await request('/language', {
        method: 'POST',
        body: new URLSearchParams({ locale, _csrf: token, returnTo: '/perfil' }),
      })
      for (const path of ['/perfil', '/videos/upload']) {
        const page = await request(path, { headers: { Accept: 'text/html' } })
        assert.equal(page.status, 200)
        const html = await page.text()
        assert.include(html, `lang="${locale}"`)
        assert.notInclude(html, 'translation missing:')
        assert.include(html, 'data-image-input')
      }
    }
  })
})
