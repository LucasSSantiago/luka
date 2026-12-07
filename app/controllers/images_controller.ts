import User from '#models/user'
import Video from '#models/video'
import AzureBlobService from '#services/azure_blob_service'
import ImageService, { InvalidImageError } from '#services/image_service'
import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import { randomUUID } from 'node:crypto'
import { rm } from 'node:fs/promises'

type ImageKind = 'avatar' | 'thumbnail'

export default class ImagesController {
  private storage = new AzureBlobService()
  private images = new ImageService()

  async avatar(ctx: HttpContext) {
    const user = await User.findOrFail(ctx.params.id)
    return this.read(ctx, user.avatarBlobName)
  }

  async thumbnail(ctx: HttpContext) {
    const video = await Video.published().where('id', ctx.params.id).firstOrFail()
    return this.read(ctx, video.thumbnailBlobName)
  }

  private async read({ response }: HttpContext, blobName: string | null) {
    response.header('Cache-Control', 'no-store')
    response.header('Referrer-Policy', 'no-referrer')
    if (!blobName) return response.notFound()
    return response.redirect(await this.storage.generateReadUrl(blobName), false)
  }

  async updateAvatar(ctx: HttpContext) {
    return this.update(ctx, 'avatar')
  }

  async updateThumbnail(ctx: HttpContext) {
    return this.update(ctx, 'thumbnail')
  }

  async removeAvatar(ctx: HttpContext) {
    return this.update(ctx, 'avatar', true)
  }

  async removeThumbnail(ctx: HttpContext) {
    return this.update(ctx, 'thumbnail', true)
  }

  private async update(ctx: HttpContext, kind: ImageKind, remove = false) {
    const file = remove
      ? null
      : ctx.request.file('image', { size: '5mb', extnames: ['jpg', 'jpeg', 'png', 'webp'] })
    try {
      return await this.save(ctx, kind, remove, file)
    } finally {
      if (file?.tmpPath) await rm(file.tmpPath, { force: true }).catch(() => {})
    }
  }

  private async save(
    ctx: HttpContext,
    kind: ImageKind,
    remove: boolean,
    file: ReturnType<HttpContext['request']['file']>
  ) {
    const { auth, params, response, i18n, logger } = ctx
    response.header('Cache-Control', 'no-store')
    const user = auth.getUserOrFail()
    const record =
      kind === 'avatar'
        ? await User.findOrFail(user.id)
        : await user
            .related('videos')
            .query()
            .where('id', params.id)
            .whereIn('status', ['pending', 'ready'])
            .firstOrFail()
    const oldBlob =
      kind === 'avatar' ? (record as User).avatarBlobName : (record as Video).thumbnailBlobName
    let newBlob: string | null = null
    let saved = false
    try {
      if (!remove) {
        if (!file?.isValid || !file.tmpPath || file.size <= 0 || file.size > 5_000_000) {
          return response.unprocessableEntity({ message: i18n.t('ui.imageInvalid') })
        }
        const image = await this.images.prepare(file.tmpPath, kind)
        newBlob = `images/${kind}/${record.id}/${randomUUID()}.webp`
        await this.storage.uploadImage(newBlob, image)
      }
      if (remove && oldBlob) await this.storage.deleteBlob(oldBlob)
      const column = kind === 'avatar' ? 'avatar_blob_name' : 'thumbnail_blob_name'
      const table = kind === 'avatar' ? 'users' : 'videos'
      const query = db.from(table).where('id', record.id)
      if (kind === 'thumbnail') query.whereIn('status', ['pending', 'ready'])
      if (oldBlob) query.where(column, oldBlob)
      else query.whereNull(column)
      const updated = await query.update({ [column]: newBlob })
      if (!updated) return response.conflict({ message: i18n.t('ui.imageConflict') })
      saved = true
      if (oldBlob && !remove) {
        try {
          await this.storage.deleteBlob(oldBlob)
        } catch {
          logger.error({ blobName: oldBlob }, 'Unable to delete replaced image')
        }
      }
      const imageUrl = newBlob
        ? `/media/${kind === 'avatar' ? 'avatars' : 'thumbnails'}/${record.id}?v=${encodeURIComponent(newBlob)}`
        : null
      return response.ok({
        imageUrl,
        kind,
        id: record.id,
        message: i18n.t(remove ? 'ui.imageRemoved' : 'ui.imageSaved'),
      })
    } catch (error) {
      if (error instanceof InvalidImageError) {
        return response.unprocessableEntity({ message: i18n.t('ui.imageInvalid') })
      }
      logger.error({ kind, id: record.id }, 'Unable to save image')
      return response.serviceUnavailable({ message: i18n.t('ui.imageError') })
    } finally {
      if (newBlob && !saved) {
        await this.storage
          .deleteBlob(newBlob)
          .catch(() => logger.error({ blobName: newBlob }, 'Unable to clean up image'))
      }
    }
  }
}
