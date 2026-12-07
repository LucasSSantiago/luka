import User from '#models/user'
import { updateProfileValidator } from '#validators/user'
import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'

export default class ProfileController {
  private publishedVideos(user: User) {
    return user
      .related('videos')
      .query()
      .where('status', 'ready')
      .preload('user', (query) => query.select('id', 'fullName', 'avatarBlobName'))
      .orderBy('createdAt', 'desc')
  }

  private async renderProfile(
    { auth, view, response, logger }: HttpContext,
    user: User,
    isOwnProfile: boolean
  ) {
    response.header('Cache-Control', 'no-store')

    let videos: Awaited<ReturnType<ProfileController['publishedVideos']>> = []
    let videosError = false

    try {
      videos = await this.publishedVideos(user)
    } catch (error) {
      logger.error({ err: error }, 'Unable to load profile videos')
      videosError = true
    }

    const following =
      !isOwnProfile && auth.user
        ? Boolean(
            await db
              .from('user_follows')
              .where('follower_id', auth.user.id)
              .where('following_id', user.id)
              .first()
          )
        : false

    // Public views receive an explicit projection, without private account fields.
    const profile = isOwnProfile
      ? user
      : {
          id: user.id,
          fullName: user.fullName,
          initials: user.initials,
          avatarUrl: user.avatarUrl,
        }

    return view.render('pages/profile', {
      user: profile,
      videos,
      videosError,
      isOwnProfile,
      following,
    })
  }

  async show(ctx: HttpContext) {
    return this.renderProfile(ctx, ctx.auth.getUserOrFail(), true)
  }

  async publicProfile(ctx: HttpContext) {
    const user = await User.query()
      .select('id', 'fullName', 'avatarBlobName')
      .where('id', ctx.params.id)
      .firstOrFail()
    if (ctx.auth.user?.id === user.id) {
      return ctx.response.redirect().toRoute('profile.show')
    }
    return this.renderProfile(ctx, user, false)
  }

  async videos({ auth, view, response, i18n }: HttpContext) {
    response.header('Cache-Control', 'no-store')
    const videos = await this.publishedVideos(auth.getUserOrFail())

    return response.ok({
      html: await view.render('components/profile/videos', { videos, isOwnProfile: true }),
      count: videos.length,
      countLabel: i18n.t('ui.publishedCount', { count: videos.length }),
    })
  }

  async publicVideos({ params, view, response, i18n }: HttpContext) {
    response.header('Cache-Control', 'no-store')
    const user = await User.query()
      .select('id', 'fullName', 'avatarBlobName')
      .where('id', params.id)
      .firstOrFail()
    const videos = await this.publishedVideos(user)
    return response.ok({
      html: await view.render('components/profile/videos', { videos, isOwnProfile: false }),
      count: videos.length,
      countLabel: i18n.t('ui.publishedCount', { count: videos.length }),
    })
  }

  async follow({ auth, params, response, i18n }: HttpContext) {
    response.header('Cache-Control', 'no-store')
    const user = auth.getUserOrFail()
    const target = await User.query().select('id').where('id', params.id).firstOrFail()
    if (user.id === target.id) {
      return response.unprocessableEntity({ message: i18n.t('ui.selfFollow') })
    }

    await db
      .table('user_follows')
      .insert({ follower_id: user.id, following_id: target.id })
      .onConflict(['follower_id', 'following_id'])
      .ignore()

    return response.ok({ following: true })
  }

  async unfollow({ auth, params, response }: HttpContext) {
    response.header('Cache-Control', 'no-store')
    const user = auth.getUserOrFail()
    const target = await User.query().select('id').where('id', params.id).firstOrFail()
    await db
      .from('user_follows')
      .where('follower_id', user.id)
      .where('following_id', target.id)
      .delete()
    return response.ok({ following: false })
  }

  async update({ auth, request, response, i18n }: HttpContext) {
    response.header('Cache-Control', 'no-store')

    // Reject extra fields instead of silently allowing a broader profile update.
    const fields = Object.keys(request.all()).filter((field) => field !== '_csrf')
    if (fields.some((field) => field !== 'fullName')) {
      return response.unprocessableEntity({ message: i18n.t('ui.nameOnly') })
    }

    const { fullName } = await request.validateUsing(updateProfileValidator)
    const user = auth.getUserOrFail()
    user.fullName = fullName
    await user.save()

    return response.ok({ fullName: user.fullName, initials: user.initials })
  }
}
