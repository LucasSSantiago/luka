import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    this.schema.alterTable('users', (table) => table.string('avatar_blob_name').nullable())
    this.schema.alterTable('videos', (table) => table.string('thumbnail_blob_name').nullable())
  }

  async down() {
    this.schema.alterTable('videos', (table) => table.dropColumn('thumbnail_blob_name'))
    this.schema.alterTable('users', (table) => table.dropColumn('avatar_blob_name'))
  }
}
