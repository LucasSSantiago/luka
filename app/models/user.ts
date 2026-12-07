import { UserSchema } from '#database/schema'
import hash from '@adonisjs/core/services/hash'
import { compose } from '@adonisjs/core/helpers'
import { withAuthFinder } from '@adonisjs/auth/mixins/lucid'
import Video from '#models/video'
import { DbRememberMeTokensProvider } from '@adonisjs/auth/session'
import { hasMany } from '@adonisjs/lucid/orm'
import type { HasMany } from '@adonisjs/lucid/types/relations'

export default class User extends compose(UserSchema, withAuthFinder(hash)) {
  static rememberMeTokens = DbRememberMeTokensProvider.forModel(User)

  @hasMany(() => Video)
  declare videos: HasMany<typeof Video>

  get avatarUrl() {
    return this.avatarBlobName
      ? `/media/avatars/${this.id}?v=${encodeURIComponent(this.avatarBlobName)}`
      : null
  }

  get initials() {
    const [first, last] = (this.fullName?.trim() || this.email?.split('@')[0] || 'U').split(/\s+/)
    if (first && last) {
      return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase()
    }
    return `${first.slice(0, 2)}`.toUpperCase()
  }

  get isAdmin() {
    return this.role === 'admin'
  }
}
