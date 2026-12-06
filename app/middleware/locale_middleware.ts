import { RequestValidator, type HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import { I18n } from '@adonisjs/i18n'
import i18nManager from '@adonisjs/i18n/services/main'

export function isSupportedLocale(locale: unknown): locale is 'pt-BR' | 'en' {
  return locale === 'pt-BR' || locale === 'en'
}

declare module '@adonisjs/core/http' {
  interface HttpContext {
    i18n: I18n
  }
}

export default class LocaleMiddleware {
  static {
    RequestValidator.messagesProvider = (ctx) => ctx.i18n?.createMessagesProvider()
  }

  async handle(ctx: HttpContext, next: NextFn) {
    const preferred = ctx.session.get('locale')
    ctx.i18n = i18nManager.locale(
      isSupportedLocale(preferred) ? preferred : i18nManager.defaultLocale
    )
    ctx.view.share({ i18n: ctx.i18n })
    ctx.containerResolver.bindValue(I18n, ctx.i18n)
    return next()
  }
}
