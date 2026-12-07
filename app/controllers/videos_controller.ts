import AzureBlobService from '#services/azure_blob_service'
import { createVideoCommentValidator, initiateVideoUploadValidator } from '#validators/video'
import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import { randomUUID } from 'node:crypto'
import Video from '#models/video'
import app from '@adonisjs/core/services/app'

export default class VideosController {
  private readonly storage = new AzureBlobService()

  async create({ view }: HttpContext) {
    return view.render('pages/videos/upload')
  }

  async destroy({ auth, params, response, session, logger, i18n }: HttpContext) {
    const video = await auth
      .getUserOrFail()
      .related('videos')
      .query()
      .where('id', params.id)
      .where('status', 'ready')
      .firstOrFail()

    try {
      if (video.thumbnailBlobName) await this.storage.deleteBlob(video.thumbnailBlobName)
      await this.storage.deleteBlob(video.blobName)
      await Video.query().where('id', video.id).where('userId', video.userId).delete()
      session.flash('success', i18n.t('ui.removed'))
    } catch (error) {
      logger.error(
        {
          videoId: video.id,
          code: error instanceof Error && 'code' in error ? error.code : undefined,
        },
        'Unable to remove video'
      )
      session.flash('error', i18n.t('ui.removeError'))
    }

    return response.redirect().status(303).toRoute('profile.show')
  }

  async startUpload({ request, response, auth }: HttpContext) {
    const user = auth.getUserOrFail()

    const payload = await request.validateUsing(initiateVideoUploadValidator)

    const blobName = `videos/${randomUUID()}.mp4`

    const authorization = await this.storage.generateUploadUrl(blobName)

    const video = await user.related('videos').create({
      title: payload.title,
      description: payload.description ?? null,
      originalFilename: payload.originalFilename,
      contentType: payload.contentType,
      blobName,
      sizeBytes: null,
      status: 'pending',
    })

    response.header('cache-control', 'no-store')

    return response.created({
      videoId: video.id,
      uploadUrl: authorization.uploadUrl,
      expiresAt: authorization.expiresAt,
    })
  }

  async completeUpload({ params, response, auth, i18n }: HttpContext) {
    const user = auth.getUserOrFail()

    const video = await user.related('videos').query().where('id', params.id).firstOrFail()

    if (video.status === 'ready') {
      return response.ok({
        videoId: video.id,
        status: video.status,
      })
    }

    if (video.status !== 'pending') {
      return response.conflict({ message: i18n.t('ui.uploadNotPending') })
    }

    try {
      const properties = await this.storage.getBlobProperties(video.blobName)

      const sizeBytes = properties.sizeBytes

      if (
        typeof sizeBytes !== 'number' ||
        !Number.isInteger(sizeBytes) ||
        sizeBytes <= 0 ||
        sizeBytes > 250_000_000
      ) {
        return response.unprocessableEntity({
          message: i18n.t('ui.fileSize'),
        })
      }

      if (properties.contentType !== 'video/mp4') {
        return response.unprocessableEntity({
          message: i18n.t('ui.uploadMime'),
        })
      }

      video.sizeBytes = sizeBytes
      video.contentType = properties.contentType
      video.status = 'ready'

      await video.save()

      return response.ok({
        videoId: video.id,
        status: video.status,
      })
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'BlobNotFound') {
        return response.conflict({
          message: i18n.t('ui.uploadMissing'),
        })
      }

      throw error
    }
  }

  private findInteractionVideo(id: string) {
    return Video.published().select('id', 'userId', 'description').where('id', id).firstOrFail()
  }

  async like(ctx: HttpContext) {
    return this.setLike(ctx)
  }

  async unlike(ctx: HttpContext) {
    return this.setLike(ctx, true)
  }

  private async setLike(ctx: HttpContext, remove = false) {
    const { auth, params, request, response, view } = ctx
    const user = auth.getUserOrFail()
    const video = await this.findInteractionVideo(params.id)

    if (remove) {
      await db
        .from('video_likes')
        .where({ video_id: video.id, user_id: user.id, reaction: 'like' })
        .delete()
    } else {
      await db
        .table('video_likes')
        .insert({ video_id: video.id, user_id: user.id, reaction: 'like' })
        .onConflict(['video_id', 'user_id'])
        .merge(['reaction'])
    }

    if (request.accepts(['html', 'json']) !== 'json') {
      return response.redirect().toRoute('videos.show', { id: video.id })
    }

    response.header('Cache-Control', 'no-store')
    const data = await this.reactionData(video, user.id)
    return response.ok({ html: await view.render('partials/video_reactions', data) })
  }

  async storeComment(ctx: HttpContext) {
    const { auth, params, request } = ctx
    const user = auth.getUserOrFail()
    const video = await this.findInteractionVideo(params.id)
    const { body } = await request.validateUsing(createVideoCommentValidator)

    await video.related('comments').create({ userId: user.id, body })

    return this.renderInteractionResult(ctx, video)
  }

  async destroyComment(ctx: HttpContext) {
    const { auth, params } = ctx
    const user = auth.getUserOrFail()
    const video = await this.findInteractionVideo(params.id)
    const comment = await video
      .related('comments')
      .query()
      .where('id', params.commentId)
      .where('userId', user.id)
      .firstOrFail()

    await comment.delete()

    return this.renderInteractionResult(ctx, video)
  }

  private async interactionData(video: Video, userId: number | undefined, requestedPage: number) {
    const page =
      Number.isInteger(requestedPage) && requestedPage > 0 ? Math.min(requestedPage, 1_000_000) : 1
    const [comments, reactions] = await Promise.all([
      video
        .related('comments')
        .query()
        .preload('user', (query) => query.select('id', 'fullName', 'avatarBlobName'))
        .orderBy('id', 'desc')
        .paginate(page, 20),
      this.reactionData(video, userId),
    ])
    comments.baseUrl(`/videos/${video.id}/watch`)

    return {
      ...reactions,
      comments,
    }
  }

  private async reactionData(video: Video, userId?: number) {
    const likes = db.from('video_likes').where({ video_id: video.id, reaction: 'like' })
    const [likeCount, ownReaction] = await Promise.all([
      likes.clone().count('* as total').first(),
      userId ? likes.clone().where('user_id', userId).select('user_id').first() : undefined,
    ])

    return { video, likeCount: Number(likeCount?.total ?? 0), liked: Boolean(ownReaction) }
  }

  private async renderInteractionResult(
    { auth, request, response, view }: HttpContext,
    video: Video
  ) {
    if (request.accepts(['html', 'json']) !== 'json') {
      return response.redirect().toRoute('videos.show', { id: video.id })
    }

    response.header('Cache-Control', 'no-store')
    const [data] = await Promise.all([
      this.interactionData(video, auth.user?.id, Number(request.input('page', 1))),
      video.load('user', (query) => query.select('id', 'fullName', 'avatarBlobName')),
    ])

    return response.ok({ html: await view.render('partials/video_interactions', data) })
  }

  async show({ auth, params, request, view, response }: HttpContext) {
    const video = await Video.published()
      .where('id', params.id)
      .preload('user', (query) => query.select('id', 'fullName', 'avatarBlobName'))
      .firstOrFail()
    const [playbackUrl, interactions, moreVideos] = await Promise.all([
      this.storage.generateReadUrl(video.blobName),
      this.interactionData(video, auth.user?.id, Number(request.input('page', 1))),
      Video.published()
        .whereNot('id', video.id)
        .preload('user', (query) => query.select('id', 'fullName', 'avatarBlobName'))
        .orderBy('createdAt', 'desc')
        .orderBy('id', 'desc')
        .limit(6),
    ])

    response.header('Cache-Control', 'no-store')
    response.header('Referrer-Policy', 'no-referrer')

    return view.render('pages/videos/show', { ...interactions, playbackUrl, moreVideos })
  }

  async recordView({ params, request, response, i18n }: HttpContext) {
    const video = await Video.published().where('id', params.id).firstOrFail()
    const cookieName = `video_view_v2_${video.id}`
    if (request.cookie(cookieName) !== '1') {
      await Video.published().where('id', video.id).increment('viewsCount', 1)
      response.cookie(cookieName, '1', {
        maxAge: '5m',
        httpOnly: true,
        secure: app.inProduction,
        sameSite: 'lax',
        path: '/',
      })
    }
    await video.refresh()
    response.header('Cache-Control', 'no-store')
    return response.ok({
      count: video.viewsCount,
      label: i18n.t('ui.viewsCount', { count: video.viewsCount }),
    })
  }

  async index({ request, view }: HttpContext) {
    const input = request.input('q', '')
    const search = typeof input === 'string' ? input.trim().slice(0, 200) : ''
    const requestedPage = Number(request.input('page', 1))
    const page =
      Number.isSafeInteger(requestedPage) && requestedPage > 0
        ? Math.min(requestedPage, 1_000_000)
        : 1
    const query = Video.published().preload('user')

    if (search) {
      const pattern = `%${search.replace(/[\\%_]/g, '\\$&')}%`
      query.where((matches) => {
        matches
          .whereRaw("title LIKE ? ESCAPE '\\'", [pattern])
          .orWhereRaw("description LIKE ? ESCAPE '\\'", [pattern])
          .orWhereHas('user', (user) => {
            user.whereRaw("full_name LIKE ? ESCAPE '\\'", [pattern])
          })
      })
    }

    const videos = await query.orderBy('createdAt', 'desc').orderBy('id', 'desc').paginate(page, 12)
    videos.baseUrl('/')
    if (search) videos.queryString({ q: search })

    return view.render('pages/home', { videos, search })
  }
}
