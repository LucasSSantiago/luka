import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    this.schema.alterTable('video_likes', (table) => {
      table.enu('reaction', ['like', 'dislike']).notNullable().defaultTo('like')
      table.index(['video_id', 'reaction'])
    })
  }

  async down() {
    this.schema.alterTable('video_likes', (table) => {
      table.dropIndex(['video_id', 'reaction'])
      table.dropColumn('reaction')
    })
  }
}
