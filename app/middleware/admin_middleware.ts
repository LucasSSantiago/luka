import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'

export default class AdminMiddleware {
  async handle({ auth, response, i18n }: HttpContext, next: NextFn) {
    if (!auth.user?.isAdmin) {
      return response.forbidden(i18n.t('ui.adminDenied'))
    }

    return next()
  }
}
