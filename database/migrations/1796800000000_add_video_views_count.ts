import { BaseSchema } from '@adonisjs/lucid/schema'

export default class extends BaseSchema {
  async up() {
    this.schema.alterTable('videos', (table) => {
      table.integer('views_count').unsigned().notNullable().defaultTo(0)
    })
  }

  async down() {
    this.schema.alterTable('videos', (table) => table.dropColumn('views_count'))
  }
}
