/// <reference lib="dom" />

import User from '#models/user'
import { setupTestDatabase } from '#tests/helpers/database'
import app from '@adonisjs/core/services/app'
import testUtils from '@adonisjs/core/services/test_utils'
import { test } from '@japa/runner'

test.group('Administração de vídeos', (group) => {
  let admin: User
  let creator: User

  group.setup(() => setupTestDatabase('admin_videos_test'))

  group.each.setup(async ({ context }) => {
    const pageErrors: string[] = []
    context.browserContext.on('page', (page) => {
      page.setDefaultTimeout(10_000)
      page.on('pageerror', (error) => pageErrors.push(error.message))
    })
    const rollback = await testUtils.db('admin_videos_test').wrapInGlobalTransaction()
    admin = await User.create({
      fullName: 'Admin Luka',
      email: 'admin@example.test',
      password: 'admin-videos-test-password',
      role: 'admin',
    })
    creator = await User.create({
      fullName: 'Criadora Lia',
      email: 'creator@example.test',
      password: 'creator-test-password',
      role: 'user',
    })
    return async () => {
      await rollback()
      context.assert.deepEqual(pageErrors, [])
    }
  })

  async function upload(title: string, status = 'ready', owner = creator) {
    return owner.related('videos').create({
      title,
      status,
      description: null,
      blobName: `${title}.mp4`,
      originalFilename: 'practice.mp4',
      contentType: 'video/mp4',
      sizeBytes: status === 'ready' ? 100 : null,
    })
  }

  test('redirects visitors to sign in and rejects anonymous API access', async ({
    visit,
    assert,
  }) => {
    await upload('Vídeo restrito à administração')
    const page = await visit('/admin/videos')
    await page.assertPath('/login')
    for (const method of ['get', 'head'] as const) {
      const response = await page.request[method]('/admin/videos', {
        headers: { Accept: 'application/json' },
        maxRedirects: 0,
      })
      assert.equal(response.status(), 401)
      assert.notInclude(await response.text(), 'Vídeo restrito à administração')
    }
  })

  test('blocks ordinary users even when they request the URL directly', async ({
    browserContext,
    visit,
    assert,
  }) => {
    await upload('Conteúdo restrito')
    await browserContext.loginAs(creator)
    const page = await visit('/admin/videos')
    await page.assertTextContains('body', 'Você não tem permissão para acessar esta área.')
    for (const route of ['/admin/videos', '/admin/usuarios']) {
      for (const method of ['get', 'head'] as const) {
        const response = await page.request[method](route, {
          headers: { Accept: 'application/json' },
          maxRedirects: 0,
        })
        assert.equal(response.status(), 403)
        assert.notInclude(await response.text(), 'Conteúdo restrito')
      }
    }
  })

  test('lists all upload states with title, author, status and upload date', async ({
    browserContext,
    visit,
    assert,
  }) => {
    const ready = await upload('Yoga publicado')
    await upload('Respiração aguardando envio', 'pending')
    await upload('Meditação com falha', 'failed')
    await upload('Vídeo indisponível', 'processing', admin)
    await browserContext.loginAs(admin)
    const page = await visit('/admin/videos')
    await page.assertText('h1', 'Vídeos da plataforma')
    await page.assertElementsCount('tbody tr', 4)
    const readyRow = page.locator('tbody tr').filter({ hasText: ready.title })
    await page.assertTextContains(readyRow, creator.fullName)
    await page.assertTextContains(readyRow, 'Publicado')
    await page.assertTextContains(readyRow, ready.createdAt.toFormat('dd/MM/yyyy'))
    await page.assertTextContains(
      page.locator('tbody tr').filter({ hasText: 'Respiração aguardando envio' }),
      'Envio pendente'
    )
    await page.assertTextContains(
      page.locator('tbody tr').filter({ hasText: 'Meditação com falha' }),
      'Falha no envio'
    )
    await page.assertTextContains(
      page.locator('tbody tr').filter({ hasText: 'Vídeo indisponível' }),
      'Indisponível'
    )
    await page.assertElementsText('thead th', ['Título', 'Autor', 'Status', 'Envio'])
    await page.assertTextContains('[role="status"]', 'de 4 vídeos')
    const response = await page.request.get('/admin/videos')
    assert.equal(response.status(), 200)
    assert.equal(response.headers()['cache-control'], 'no-store')
  })

  test('connects the admin tabs and preserves the existing user search and video counts', async ({
    browserContext,
    visit,
    assert,
  }) => {
    await upload('Prática publicada')
    await upload('Prática pendente', 'pending')
    await browserContext.loginAs(admin)
    const page = await visit('/admin/usuarios')
    const nav = page.getByRole('navigation', { name: 'Navegação administrativa' })
    await page.assertText('h1', 'Usuários da plataforma')
    assert.equal(
      await nav.getByRole('link', { name: 'Usuários', exact: true }).getAttribute('aria-current'),
      'page'
    )
    await page.getByRole('searchbox', { name: 'Buscar por nome ou e-mail' }).fill(creator.email)
    await page.getByRole('button', { name: 'Buscar', exact: true }).click()
    await page.assertElementsCount('tbody tr', 1)
    await page.assertTextContains('tbody', creator.fullName)
    assert.equal(await page.locator('tbody td').nth(2).innerText(), '2')
    await nav.getByRole('link', { name: 'Vídeos', exact: true }).click()
    await page.assertPath('/admin/videos')
    assert.equal(
      await nav.getByRole('link', { name: 'Vídeos', exact: true }).getAttribute('aria-current'),
      'page'
    )
    await nav.getByRole('link', { name: 'Usuários', exact: true }).click()
    await page.assertPath('/admin/usuarios')
    await page.assertText('h1', 'Usuários da plataforma')
  })

  test('paginates five videos at a time and preserves the title search', async ({
    browserContext,
    visit,
    assert,
  }) => {
    for (let index = 1; index <= 7; index++) {
      await upload(`Sessão ${index}`)
    }
    await upload('Outro conteúdo')
    await browserContext.loginAs(admin)
    const page = await visit('/admin/videos')
    await page.getByRole('searchbox', { name: 'Buscar por título ou autor' }).fill('  Sessão  ')
    await page.getByRole('button', { name: 'Buscar', exact: true }).click()
    await page.assertInputValue('#videos-search', 'Sessão')
    await page.assertElementsCount('tbody tr', 5)
    await page.assertTextContains('tbody tr:first-child', 'Sessão 7')
    await page.assertTextContains('[role="status"]', 'Mostrando 1–5 de 7 vídeos')
    const nextUrl = await page
      .getByRole('link', { name: 'Próxima', exact: true })
      .getAttribute('href')
    assert.equal(new URL(nextUrl!, page.url()).searchParams.get('search'), 'Sessão')
    await page.getByRole('link', { name: 'Próxima', exact: true }).click()
    await page.assertElementsCount('tbody tr', 2)
    await page.assertTextContains('[role="status"]', 'Mostrando 6–7 de 7 vídeos')
    await page.assertDisabled(page.getByRole('button', { name: 'Próxima', exact: true }))
    await page.getByRole('link', { name: 'Anterior', exact: true }).click()
    await page.assertElementsCount('tbody tr', 5)
    await page.assertInputValue('#videos-search', 'Sessão')
  })

  test('filters by the author of the video', async ({ browserContext, visit }) => {
    await upload('Alongamento da criadora')
    await upload('Yoga do administrador', 'ready', admin)
    await browserContext.loginAs(admin)
    const page = await visit('/admin/videos')
    await page.getByRole('searchbox', { name: 'Buscar por título ou autor' }).fill('Criadora Lia')
    await page.getByRole('button', { name: 'Buscar', exact: true }).click()
    await page.assertElementsCount('tbody tr', 1)
    await page.assertTextContains('tbody', 'Alongamento da criadora')
  })

  test('shows empty results and disables pagination when there are no videos', async ({
    browserContext,
    visit,
  }) => {
    await browserContext.loginAs(admin)
    const page = await visit('/admin/videos')
    await page.assertTextContains('tbody', 'Nenhum vídeo nesta página.')
    await page.assertTextContains('[role="status"]', 'Mostrando 0–0 de 0 vídeos')
    await page.assertDisabled(page.getByRole('button', { name: 'Anterior', exact: true }))
    await page.assertDisabled(page.getByRole('button', { name: 'Próxima', exact: true }))
    await page.getByRole('searchbox', { name: 'Buscar por título ou autor' }).fill('Inexistente')
    await page.getByRole('button', { name: 'Buscar', exact: true }).click()
    await page.assertTextContains('tbody', 'Nenhum vídeo encontrado para esta busca.')
  })

  test('handles invalid pagination and malformed search parameters', async ({
    browserContext,
    visit,
    assert,
  }) => {
    await upload('Yoga seguro')
    await browserContext.loginAs(admin)
    const page = await visit('/admin/videos?page=-1&search[title]=Yoga')
    await page.assertInputValue('#videos-search', '')
    await page.assertTextContains('tbody', 'Yoga seguro')
    await page.goto('/admin/videos?page=invalid')
    await page.assertTextContains('[role="status"]', 'Mostrando 1–1 de 1 vídeos')
    await page.goto(`/admin/videos?search=${'x'.repeat(201)}`)
    const value = await page
      .getByRole('searchbox', { name: 'Buscar por título ou autor' })
      .inputValue()
    assert.lengthOf(value, 200)
    await page.assertTextContains('tbody', 'Nenhum vídeo encontrado para esta busca.')
  })

  for (const theme of ['light', 'dark']) {
    test(`keeps the admin table usable across screen sizes in ${theme}`, async ({
      browserContext,
      visit,
      assert,
    }) => {
      await upload('Yoga para começar o dia com calma')
      await upload('Meditação para desacelerar', 'pending')
      await upload('Alongamento suave', 'failed')
      await browserContext.loginAs(admin)
      const page = await visit('/admin/videos')
      if (theme === 'dark') {
        await page.getByRole('button', { name: 'Ativar tema escuro' }).click()
      }
      for (const width of [1440, 768, 375, 320]) {
        await page.setViewportSize({ width, height: 1000 })
        await page.assertVisible(page.getByRole('region', { name: 'Tabela de vídeos' }))
        assert.isTrue(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
        if (width < 900) {
          assert.isTrue(
            await page
              .getByRole('region', { name: 'Tabela de vídeos' })
              .evaluate((element) => element.scrollWidth > element.clientWidth)
          )
        }
        await page.screenshot({
          path: app.tmpPath(`admin-videos-${theme}-${width}.png`),
          fullPage: true,
        })
      }
    })
  }
})
