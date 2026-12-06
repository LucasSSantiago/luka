import AzureBlobService from '#services/azure_blob_service'
import { createVideoCommentValidator, initiateVideoUploadValidator } from '#validators/video'
import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import { randomUUID } from 'node:crypto'
import Video from '#models/video'

export default class VideosController {
  private readonly storage = new AzureBlobService()

  async create({ view }: HttpContext) {
    return view.render('pages/videos/upload')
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

  async completeUpload({ params, response, auth }: HttpContext) {
    const user = auth.getUserOrFail()

    const video = await user.related('videos').query().where('id', params.id).firstOrFail()

    if (video.status === 'ready') {
      return response.ok({
        videoId: video.id,
        status: video.status,
      })
    }

    if (video.status !== 'pending') {
      return response.conflict({ message: 'o video não está aguardando upload' })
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
          message: 'o arquivo deve ter entre 1 e 250mb',
        })
      }

      if (properties.contentType !== 'video/mp4') {
        return response.unprocessableEntity({
          message: 'O tipo declarado do arquivo deve ser video/mp4.',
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
          message: 'O arquivo ainda não foi encontrado. Conclua o envio antes de confirmar',
        })
      }

      throw error
    }
  }

  async like(ctx: HttpContext) {
    const { auth, params } = ctx
    const user = auth.getUserOrFail()
    const video = await Video.published().select('id').where('id', params.id).firstOrFail()

    await db
      .table('video_likes')
      .insert({ video_id: video.id, user_id: user.id })
      .onConflict(['video_id', 'user_id'])
      .ignore()

    return this.renderInteractionResult(ctx, video)
  }

  async unlike(ctx: HttpContext) {
    const { auth, params } = ctx
    const user = auth.getUserOrFail()
    const video = await Video.published().select('id').where('id', params.id).firstOrFail()

    await db.from('video_likes').where('video_id', video.id).where('user_id', user.id).delete()

    return this.renderInteractionResult(ctx, video)
  }

  async storeComment(ctx: HttpContext) {
    const { auth, params, request } = ctx
    const user = auth.getUserOrFail()
    const video = await Video.published().select('id').where('id', params.id).firstOrFail()
    const { body } = await request.validateUsing(createVideoCommentValidator)

    await video.related('comments').create({ userId: user.id, body })

    return this.renderInteractionResult(ctx, video)
  }

  async destroyComment(ctx: HttpContext) {
    const { auth, params } = ctx
    const user = auth.getUserOrFail()
    const video = await Video.published().select('id').where('id', params.id).firstOrFail()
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
    const likes = db.from('video_likes').where('video_id', video.id)
    const [comments, likeCount, ownLike] = await Promise.all([
      video
        .related('comments')
        .query()
        .preload('user', (query) => query.select('id', 'fullName'))
        .orderBy('id', 'desc')
        .paginate(page, 20),
      likes.clone().count('* as total').first(),
      userId ? likes.clone().where('user_id', userId).first() : undefined,
    ])
    comments.baseUrl(`/videos/${video.id}/watch`)

    return {
      video,
      comments,
      likeCount: Number(likeCount?.total ?? 0),
      liked: Boolean(ownLike),
    }
  }

  private async renderInteractionResult(
    { auth, request, response, view }: HttpContext,
    video: Video
  ) {
    if (request.accepts(['html', 'json']) !== 'json') {
      return response.redirect().toRoute('videos.show', { id: video.id })
    }

    response.header('Cache-Control', 'no-store')
    const data = await this.interactionData(video, auth.user?.id, Number(request.input('page', 1)))

    return response.ok({ html: await view.render('partials/video_interactions', data) })
  }

  async show({ auth, params, request, view, response }: HttpContext) {
    const video = await Video.published()
      .where('id', params.id)
      .preload('user', (query) => query.select('id', 'fullName'))
      .firstOrFail()
    const [playbackUrl, interactions] = await Promise.all([
      this.storage.generateReadUrl(video.blobName),
      this.interactionData(video, auth.user?.id, Number(request.input('page', 1))),
    ])

    response.header('Cache-Control', 'no-store')
    response.header('Referrer-Policy', 'no-referrer')

    return view.render('pages/videos/show', { ...interactions, playbackUrl })
  }

  async index({ view }: HttpContext) {
    const videos = await Video.published().preload('user').orderBy('createdAt', 'desc')

    return view.render('pages/home', { videos })
  }
}
