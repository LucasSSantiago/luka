import { VideoSchema } from '#database/schema'
import User from '#models/user'
import VideoComment from '#models/video_comment'
import { belongsTo, hasMany } from '@adonisjs/lucid/orm'
import type { BelongsTo, HasMany } from '@adonisjs/lucid/types/relations'

export default class Video extends VideoSchema {
  @belongsTo(() => User)
  declare user: BelongsTo<typeof User>

  @hasMany(() => VideoComment)
  declare comments: HasMany<typeof VideoComment>

  get thumbnailUrl() {
    return this.thumbnailBlobName
      ? `/media/thumbnails/${this.id}?v=${encodeURIComponent(this.thumbnailBlobName)}`
      : null
  }

  static published() {
    return this.query().where('status', 'ready')
  }
}
