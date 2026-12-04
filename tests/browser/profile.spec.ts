/// <reference lib="dom" />

import User from '#models/user'
import Video from '#models/video'
import app from '@adonisjs/core/services/app'
import testUtils from '@adonisjs/core/services/test_utils'
import db from '@adonisjs/lucid/services/db'
import { test } from '@japa/runner'
import { setupTestDatabase } from '#tests/helpers/database'

test.group('Meu Perfil', (group) => {
  let user: User
  let otherUser: User

  group.setup(() => setupTestDatabase('profile_test'))

  group.each.setup(async ({ context }) => {
    const pageErrors: string[] = []
    context.browserContext.on('page', (page) => {
      page.setDefaultTimeout(10_000)
      page.on('pageerror', (error) => pageErrors.push(error.message))
    })
    const rollback = await testUtils.db('profile_test').wrapInGlobalTransaction()
    user = await User.create({
      fullName: 'Lia Santos',
      email: 'lia@example.test',
      password: 'password-for-profile-tests',
    })
    otherUser = await User.create({
      fullName: 'Outra Pessoa',
      email: 'private@example.test',
      password: 'another-test-password',
    })
    return async () => {
      await rollback()
      context.assert.deepEqual(pageErrors, [])
    }
  })

  async function publish(title: string, owner = user, status = 'ready') {
    return owner.related('videos').create({
      title,
      status,
      description: null,
      blobName: `${title}.mp4`,
      originalFilename: 'practice.mp4',
      contentType: 'video/mp4',
      sizeBytes: 100,
    })
  }

  test('requires authentication for the page and its video endpoint', async ({ visit, assert }) => {
    const page = await visit('/perfil')
    assert.equal(new URL(page.url()).pathname, '/login')
    const response = await page.request.get('/perfil/videos', {
      headers: { Accept: 'application/json' },
      maxRedirects: 0,
    })
    assert.equal(response.status(), 401)
  })

  test('preserves sign-in, the home video grid and navigation to the existing upload form', async ({
    visit,
    assert,
  }) => {
    await publish('Prática da home')
    const page = await visit('/login')
    await page.getByRole('textbox', { name: 'E-mail', exact: true }).fill(user.email)
    await page.getByLabel('Senha', { exact: true }).fill('password-for-profile-tests')
    await page.getByRole('button', { name: 'Entrar', exact: true }).click()
    await page.assertPath('/')
    await page.assertTextContains('article', 'Prática da home')
    const homeCardClasses = await page.locator('article').first().getAttribute('class')
    const homeCover = await page.locator('article > div').first().innerHTML()
    await page.locator('summary').click()
    await page.getByRole('link', { name: 'Ver perfil', exact: true }).click()
    await page.assertPath('/perfil')
    assert.equal(await page.locator('article').first().getAttribute('class'), homeCardClasses)
    assert.equal(await page.locator('article > div').first().innerHTML(), homeCover)
    await page.assertElementsCount('.profile-actions a', 0)
    await page.getByRole('link', { name: 'Publicar vídeo', exact: true }).click()
    await page.assertPath('/videos/upload')
    await page.assertNotDisabled(page.getByRole('button', { name: 'Enviar vídeo' }))
    assert.equal(await page.locator('#video-upload-form').getAttribute('action'), '/videos/uploads')
  })

  test('shows only the authenticated user’s published videos and private profile data', async ({
    browserContext,
    visit,
    assert,
  }) => {
    const video = await publish('Minha prática publicada')
    await publish('Envio pendente', user, 'pending')
    await publish('Vídeo de outra pessoa', otherUser)
    await browserContext.loginAs(user)
    const page = await visit('/perfil')

    await page.assertTextContains('h1', user.fullName)
    await page.assertTextContains('.profile-info', 'lia@example.test')
    await page.assertTextContains('.profile-info', '1 vídeo publicado')
    await page.assertElementsCount('article', 1)
    assert.equal(
      await page.locator('article h3 a').getAttribute('href'),
      `/videos/${video.id}/watch`
    )
    assert.notInclude(await page.locator('main').innerText(), 'Envio pendente')
    assert.notInclude(await page.locator('main').innerText(), otherUser.email)

    const response = await page.request.get('/perfil/videos')
    assert.equal(response.status(), 200)
    const result = await response.json()
    assert.equal(result.count, 1)
    assert.include(result.html, video.title)
    assert.notInclude(result.html, user.email)
    assert.notInclude(result.html, otherUser.email)
    assert.equal(response.headers()['cache-control'], 'no-store')

    await page.locator('summary').click()
    assert.equal(
      await page.getByRole('link', { name: 'Ver perfil', exact: true }).getAttribute('href'),
      '/perfil'
    )
    assert.equal(
      await page
        .getByRole('link', { name: 'Publicar vídeo', exact: true })
        .first()
        .getAttribute('href'),
      '/videos/upload'
    )

    await page.goto('/')
    const ownCard = page.locator('article').filter({ hasText: video.title })
    const otherCard = page.locator('article').filter({ hasText: 'Vídeo de outra pessoa' })
    await page.assertText(ownCard.locator('.video-author-avatar'), user.initials)
    await page.assertText(otherCard.locator('.video-author-avatar'), otherUser.initials)
  })

  test('validates edits, discards cancelled changes, traps focus and closes with Escape', async ({
    browserContext,
    visit,
    assert,
  }) => {
    await browserContext.loginAs(user)
    const page = await visit('/perfil')
    await page.getByRole('button', { name: 'Editar perfil', exact: true }).click()
    const input = page.getByRole('textbox', { name: 'Nome', exact: true })
    const save = page.getByRole('button', { name: 'Salvar alterações', exact: true })
    assert.equal(await input.inputValue(), user.fullName)
    assert.isTrue(await input.evaluate((element) => element === document.activeElement))
    assert.isTrue(await save.isDisabled())
    await input.fill('   ')
    assert.isTrue(await save.isDisabled())
    await page.assertTextContains('#profile-name-error', 'Informe seu nome.')
    await input.fill('Nome descartado')
    await page.getByRole('button', { name: 'Cancelar', exact: true }).click()
    assert.isFalse(await page.locator('dialog').isVisible())
    await page.getByRole('button', { name: 'Editar perfil', exact: true }).click()
    assert.equal(await input.inputValue(), user.fullName)
    await input.fill('Outro rascunho')
    await page.assertNotDisabled(save)
    await input.focus()
    await page.keyboard.press('Shift+Tab')
    assert.isTrue(
      await save.evaluate((element) => element === document.activeElement),
      await page.evaluate(() => document.activeElement?.outerHTML)
    )
    await page.keyboard.press('Tab')
    assert.isTrue(await input.evaluate((element) => element === document.activeElement))
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => !document.querySelector('dialog')?.open)
    assert.isTrue(
      await page
        .getByRole('button', { name: 'Editar perfil', exact: true })
        .evaluate((element) => element === document.activeElement)
    )
    await user.refresh()
    assert.equal(user.fullName, 'Lia Santos')
  })

  test('persists the trimmed name and immediately updates the header, navbar avatar and video author', async ({
    browserContext,
    visit,
    assert,
  }) => {
    await publish('Minha meditação')
    await browserContext.loginAs(user)
    const page = await visit('/perfil')
    await page.getByRole('button', { name: 'Editar perfil', exact: true }).click()
    await page.getByRole('textbox', { name: 'Nome', exact: true }).fill('  Carolina Silva  ')
    await page.getByRole('button', { name: 'Salvar alterações', exact: true }).click()
    await page.waitForFunction(
      () =>
        !document.querySelector('dialog')?.open ||
        !!document.querySelector('.profile-modal-error')?.textContent?.trim()
    )
    const saveError = await page.locator('.profile-modal-error').textContent()
    assert.equal(saveError?.trim(), '')
    await page.assertTextContains('h1', 'Carolina Silva')
    await page.assertTextContains('summary', 'CS')
    await page.assertTextContains('article', 'Carolina Silva')
    await page.assertText('.video-author-avatar', 'CS')
    await page.assertTextContains('.profile-feedback', 'Perfil atualizado com sucesso!')
    await user.refresh()
    assert.equal(user.fullName, 'Carolina Silva')
    assert.equal(user.email, 'lia@example.test')
    assert.equal(user.role, 'user')
    assert.equal(new URL(page.url()).pathname, '/perfil')
    await page.reload()
    await page.assertTextContains('h1', 'Carolina Silva')
  })

  test('rejects blank or invalid names, extra fields and requests without CSRF', async ({
    browserContext,
    visit,
    assert,
  }) => {
    await browserContext.loginAs(user)
    const page = await visit('/perfil')
    const csrf = await page.locator('dialog input[name="_csrf"]').inputValue()
    for (const payload of [
      {},
      { fullName: '' },
      { fullName: '   ' },
      { fullName: null },
      { fullName: ['invalid'] },
      { fullName: 'x'.repeat(256) },
      { fullName: 'Changed', email: 'changed@example.test' },
      { fullName: 'Changed', password: 'changed-password' },
      { fullName: 'Changed', role: 'admin' },
      { fullName: 'Changed', id: otherUser.id },
      { fullName: 'Changed', userId: otherUser.id },
    ]) {
      const response = await page.request.patch('/perfil', {
        headers: { 'Accept': 'application/json', 'X-CSRF-TOKEN': csrf },
        data: payload,
      })
      assert.equal(response.status(), 422, JSON.stringify(payload))
    }
    const forbidden = await page.request.patch('/perfil', {
      headers: { Accept: 'application/json', Referer: page.url() },
      data: { fullName: 'Changed' },
      maxRedirects: 0,
    })
    assert.equal(forbidden.status(), 302)
    assert.include(forbidden.headers().location, '/perfil')
    await user.refresh()
    await otherUser.refresh()
    assert.equal(user.fullName, 'Lia Santos')
    assert.equal(otherUser.fullName, 'Outra Pessoa')
  })

  test('preserves the draft on a save failure and prevents duplicate submissions', async ({
    browserContext,
    visit,
    assert,
  }) => {
    await browserContext.loginAs(user)
    const page = await visit('/perfil')
    let releaseRequest!: () => void
    const requestGate = new Promise<void>((resolve) => {
      releaseRequest = resolve
    })
    await page.route('**/perfil', async (route) => {
      if (route.request().method() !== 'PATCH') return route.continue()
      await requestGate
      return route.fulfill({ status: 500, json: { message: 'Não foi possível salvar agora.' } })
    })
    await page.getByRole('button', { name: 'Editar perfil', exact: true }).click()
    const input = page.getByRole('textbox', { name: 'Nome', exact: true })
    await input.fill('Novo Nome')
    await page.getByRole('button', { name: 'Salvar alterações', exact: true }).click()
    await page.waitForSelector('button:disabled:text("Salvando")')
    assert.isTrue(await input.isDisabled())
    releaseRequest()
    await page.assertTextContains('dialog [role="alert"]', 'Não foi possível salvar agora.')
    assert.isTrue(await page.locator('dialog').isVisible())
    assert.equal(await input.inputValue(), 'Novo Nome')
    await page.unroute('**/perfil')
    await page.getByRole('button', { name: 'Salvar alterações', exact: true }).click()
    await page.assertTextContains('h1', 'Novo Nome')
    await user.refresh()
    assert.equal(user.fullName, 'Novo Nome')
  })

  test('offers loading, error, retry and empty states for published videos', async ({
    browserContext,
    visit,
    assert,
  }) => {
    await browserContext.loginAs(user)
    const page = await visit('/perfil')
    await page.assertTextContains('.profile-empty', 'Você ainda não publicou nenhum vídeo.')
    let releaseRequest!: () => void
    const requestGate = new Promise<void>((resolve) => {
      releaseRequest = resolve
    })
    await page.route('**/perfil/videos', async (route) => {
      await requestGate
      return route.fulfill({ status: 500, json: { message: 'Falha temporária' } })
    })
    await page
      .getByRole('button', { name: 'Tentar novamente', includeHidden: true })
      .evaluate((element) => element.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    await page.assertVisible('.profile-videos [role="status"]')
    await page.assertTextContains('.profile-videos [role="status"]', 'Carregando seus vídeos…')
    releaseRequest()
    await page.assertTextContains('.profile-videos-error', 'Não foi possível carregar seus vídeos.')
    await page.unroute('**/perfil/videos')
    await publish('Prática após tentar novamente')
    await page.getByRole('button', { name: 'Tentar novamente' }).click()
    await page.assertTextContains('article', 'Prática após tentar novamente')
    await page.assertVisible('article')
    await page.assertTextContains('.profile-info', '1 vídeo publicado')
    assert.isFalse(await page.locator('.profile-videos-error').isVisible())
  })

  test('keeps the profile available when the initial video query fails', async ({
    browserContext,
    visit,
  }) => {
    await publish('Vídeo recuperado')
    await browserContext.loginAs(user)
    await db.connection().schema.renameTable('videos', 'unavailable_profile_videos')
    let page
    try {
      page = await visit('/perfil')
      await page.assertTextContains('h1', user.fullName)
      await page.assertTextContains(
        '.profile-videos-error',
        'Não foi possível carregar seus vídeos.'
      )
    } finally {
      await db.connection().schema.renameTable('unavailable_profile_videos', 'videos')
    }
    await page.getByRole('button', { name: 'Tentar novamente' }).click()
    await page.assertTextContains('article', 'Vídeo recuperado')
    await page.assertVisible('article')
  })

  test('opens the author profile from the avatar without exposing private account data', async ({
    visit,
    assert,
  }) => {
    await publish('Prática de Lia')
    const publicVideo = await publish('Prática pública da outra pessoa', otherUser)
    await publish('Envio privado pendente', otherUser, 'pending')
    const page = await visit('/')
    const card = page.locator('article').filter({ hasText: publicVideo.title })
    await card.getByRole('link', { name: `Ver perfil de ${otherUser.fullName}` }).click()
    await page.assertPath(`/perfil/${otherUser.id}`)
    await page.assertText('h1', otherUser.fullName)
    await page.assertTextContains('.profile-info', '1 vídeo publicado')
    await page.assertElementsCount('article', 1)
    await page.assertTextContains('article', publicVideo.title)
    await page.assertNotExists('dialog')
    await page.assertNotExists(page.getByRole('button', { name: 'Editar perfil', exact: true }))
    assert.equal(
      await page.getByRole('link', { name: 'Seguir', exact: true }).getAttribute('href'),
      '/login'
    )
    const html = await page.content()
    assert.notInclude(html, user.email)
    assert.notInclude(html, otherUser.email)
    assert.notInclude(html, 'Envio privado pendente')
    const response = await page.request.get(`/perfil/${otherUser.id}/videos`)
    assert.equal(response.status(), 200)
    const result = await response.json()
    assert.equal(result.count, 1)
    assert.notInclude(result.html, otherUser.email)
    assert.notInclude(result.html, user.email)
    assert.include(result.html, publicVideo.title)
    assert.equal(response.headers()['cache-control'], 'no-store')
  })

  test('opens Meu Perfil when the authenticated user clicks their own avatar', async ({
    browserContext,
    visit,
  }) => {
    await publish('Minha prática')
    await browserContext.loginAs(user)
    const page = await visit('/')
    await page
      .locator('article')
      .getByRole('link', { name: `Ver perfil de ${user.fullName}` })
      .click()
    await page.assertPath('/perfil')
    await page.assertVisible(page.getByRole('button', { name: 'Editar perfil', exact: true }))
    await page.assertTextContains('.profile-info', user.email)
    await page.assertNotExists('.profile-follow-button')
  })

  test('persists following and unfollowing without replacing the signed-in user identity', async ({
    browserContext,
    visit,
    assert,
  }) => {
    await browserContext.loginAs(user)
    const page = await visit(`/perfil/${otherUser.id}`)
    await page.assertText('h1', otherUser.fullName)
    await page.assertText('summary', user.initials)
    await page.assertText('.profile-avatar', otherUser.initials)
    await page.assertTextContains('.profile-empty', 'Este perfil ainda não publicou nenhum vídeo.')
    assert.notInclude(await page.content(), otherUser.email)
    const follow = page.locator('.profile-follow-button')
    await page.assertText(follow, 'Seguir')
    await follow.click()
    await page.assertText(follow, 'Seguindo')
    assert.equal(await follow.getAttribute('aria-pressed'), 'true')
    assert.lengthOf(
      await db
        .from('user_follows')
        .where('follower_id', user.id)
        .where('following_id', otherUser.id),
      1
    )
    await page.reload()
    await page.assertText(follow, 'Seguindo')
    await page.assertText('summary', user.initials)
    await follow.click()
    await page.assertText(follow, 'Seguir')
    assert.isEmpty(await db.from('user_follows').where('follower_id', user.id))
    await page.reload()
    await page.assertText(follow, 'Seguir')
  })

  test('secures following with authentication, CSRF, unique relationships and the session user', async ({
    browserContext,
    browser,
    visit,
    assert,
  }) => {
    await browserContext.loginAs(user)
    const page = await visit(`/perfil/${otherUser.id}`)
    const csrf = await page.locator('.profile-actions input[name="_csrf"]').inputValue()
    const headers = { 'Accept': 'application/json', 'X-CSRF-TOKEN': csrf }
    const selfFollow = await page.request.post(`/perfil/${user.id}/seguir`, { headers, data: {} })
    assert.equal(selfFollow.status(), 422)
    const missing = await page.request.post('/perfil/999999999/seguir', { headers, data: {} })
    assert.equal(missing.status(), 404)
    const missingProfile = await page.request.get('/perfil/999999999')
    assert.equal(missingProfile.status(), 404)
    const forged = await page.request.post(`/perfil/${otherUser.id}/seguir`, {
      headers,
      data: { follower_id: otherUser.id, following_id: user.id },
    })
    assert.equal(forged.status(), 200)
    const repeated = await page.request.post(`/perfil/${otherUser.id}/seguir`, {
      headers,
      data: {},
    })
    assert.equal(repeated.status(), 200)
    const follows = await db.from('user_follows')
    assert.lengthOf(follows, 1)
    assert.equal(follows[0].follower_id, user.id)
    assert.equal(follows[0].following_id, otherUser.id)
    const noCsrf = await page.request.delete(`/perfil/${otherUser.id}/seguir`, {
      headers: { Accept: 'application/json', Referer: page.url() },
      data: {},
      maxRedirects: 0,
    })
    assert.equal(noCsrf.status(), 302)
    assert.lengthOf(await db.from('user_follows'), 1)
    await db.table('user_follows').insert({ follower_id: otherUser.id, following_id: user.id })
    for (let attempt = 0; attempt < 2; attempt++) {
      const unfollowed = await page.request.delete(`/perfil/${otherUser.id}/seguir`, {
        headers,
        data: {},
      })
      assert.equal(unfollowed.status(), 200)
    }
    const remaining = await db.from('user_follows')
    assert.lengthOf(remaining, 1)
    assert.equal(remaining[0].follower_id, otherUser.id)
    assert.equal(remaining[0].following_id, user.id)

    const anonymous = await browser.newContext({ baseURL: new URL(page.url()).origin })
    try {
      const anonymousPage = await anonymous.visit('/login')
      const anonymousCsrf = await anonymousPage.locator('input[name="_csrf"]').inputValue()
      for (const method of ['post', 'delete'] as const) {
        const denied = await anonymousPage.request[method](`/perfil/${otherUser.id}/seguir`, {
          headers: { 'Accept': 'application/json', 'X-CSRF-TOKEN': anonymousCsrf },
          data: {},
          maxRedirects: 0,
        })
        assert.equal(denied.status(), 401)
      }
    } finally {
      await anonymous.close()
    }
    assert.lengthOf(await db.from('user_follows'), 1)
  })

  test('preserves following state on request failure and prevents duplicate submissions', async ({
    browserContext,
    visit,
    assert,
  }) => {
    await browserContext.loginAs(user)
    const page = await visit(`/perfil/${otherUser.id}`)
    let releaseRequest!: () => void
    const requestGate = new Promise<void>((resolve) => {
      releaseRequest = resolve
    })
    const url = `**/perfil/${otherUser.id}/seguir`
    await page.route(url, async (route) => {
      await requestGate
      return route.fulfill({ status: 500, json: { message: 'Falha temporária ao seguir.' } })
    })
    const follow = page.locator('.profile-follow-button')
    await follow.click()
    await page.assertDisabled(follow)
    await page.assertText(follow, 'Salvando…')
    releaseRequest()
    await page.assertTextContains('.profile-actions [role="alert"]', 'Falha temporária ao seguir.')
    await page.assertVisible('.profile-actions [role="alert"]')
    await page.assertText(follow, 'Seguir')
    assert.isEmpty(await db.from('user_follows'))
    await page.unroute(url)
    await follow.click()
    await page.assertText(follow, 'Seguindo')
    assert.lengthOf(await db.from('user_follows'), 1)
  })

  for (const theme of ['light', 'dark']) {
    test(`reuses the profile layout for another author in ${theme}`, async ({
      browserContext,
      visit,
      assert,
    }) => {
      await publish('Prática pública', otherUser)
      await browserContext.loginAs(user)
      const page = await visit(`/perfil/${otherUser.id}`)
      if (theme === 'dark') {
        await page.getByRole('button', { name: 'Ativar tema escuro' }).click()
      }
      for (const width of [1440, 375, 320]) {
        await page.setViewportSize({ width, height: 900 })
        await page.assertText('h1', otherUser.fullName)
        await page.assertText('summary', user.initials)
        await page.assertText('.profile-avatar', otherUser.initials)
        await page.assertVisible('.profile-follow-button')
        assert.isTrue(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
        assert.notInclude(await page.content(), otherUser.email)
        await page.screenshot({
          path: app.tmpPath(`public-profile-${theme}-${width}.png`),
          fullPage: true,
        })
      }
    })

    test(`keeps the full-width cover, avatar overlap and modal within the viewport in ${theme}`, async ({
      browserContext,
      visit,
      assert,
    }) => {
      await publish('Meditação guiada para desacelerar')
      await publish('Yoga para começar o dia com calma')
      await publish('Alongamento suave para o corpo todo')
      await browserContext.loginAs(user)
      const page = await visit('/perfil')
      if (theme === 'dark') {
        await page.getByRole('button', { name: 'Ativar tema escuro' }).click()
      }
      await page.assertElementsCount('article .video-cover__art', 3)
      await page.assertElementsCount('article .video-cover__play', 3)
      for (const width of [1440, 768, 375, 320]) {
        await page.setViewportSize({ width, height: 900 })
        const cover = (await page.locator('.profile-cover').boundingBox())!
        const avatar = (await page.locator('.profile-avatar').boundingBox())!
        assert.equal(cover.x, 0)
        assert.equal(cover.width, width)
        assert.isBelow(avatar.y, cover.y + cover.height)
        assert.isAbove(avatar.y + avatar.height, cover.y + cover.height)
        const info = (await page.locator('.profile-info').boundingBox())!
        const email = (await page.locator('.profile-email').boundingBox())!
        const edit = (await page
          .getByRole('button', { name: 'Editar perfil', exact: true })
          .boundingBox())!
        assert.closeTo(avatar.width, avatar.height, 0.1)
        assert.isAtLeast(info.x, avatar.x + avatar.width)
        assert.isAtLeast(edit.y, email.y + email.height)
        assert.isAtMost(edit.x + edit.width, width)
        await page.assertElementsCount('main a[href="/videos/upload"]', 0)
        assert.isTrue(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
        const coverUrl = await page
          .locator('.profile-cover')
          .evaluate((element) => getComputedStyle(element).backgroundImage)
        assert.include(coverUrl, `cover-${theme}.svg`)
        const asset = await page.request.get(`/images/profile/cover-${theme}.svg`)
        assert.equal(asset.status(), 200)
        const assetBody = await asset.body()
        assert.isAbove(assetBody.length, 0)
        await page.screenshot({
          path: app.tmpPath(`profile-${theme}-${width}.png`),
          fullPage: true,
        })
        await page.getByRole('button', { name: 'Editar perfil', exact: true }).click()
        await page.getByRole('textbox', { name: 'Nome', exact: true }).focus()
        const modal = (await page.locator('dialog').boundingBox())!
        assert.isAtLeast(modal.x, 0)
        assert.isAtMost(modal.x + modal.width, width)
        assert.isAtLeast(modal.y, 0)
        assert.isAtMost(modal.y + modal.height, 900)
        await page.screenshot({ path: app.tmpPath(`profile-modal-${theme}-${width}.png`) })
        await page.keyboard.press('Escape')
        await page.waitForFunction(() => !document.querySelector('dialog')?.open)
      }
      assert.lengthOf(await Video.query().where('userId', user.id), 3)
    })
  }
})
