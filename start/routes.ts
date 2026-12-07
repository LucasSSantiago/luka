import { middleware } from '#start/kernel'
import { controllers } from '#generated/controllers'
import router from '@adonisjs/core/services/router'
import { isSupportedLocale } from '#middleware/locale_middleware'
const ImagesController = () => import('#controllers/images_controller')
const AdminUsersController = () => import('#controllers/admin/users_controller')
const AdminVideosController = () => import('#controllers/admin/videos_controller')

router.get('/media/avatars/:id', [ImagesController, 'avatar']).as('images.avatar')
router.get('/media/thumbnails/:id', [ImagesController, 'thumbnail']).as('images.thumbnail')

router.get('/', [controllers.Videos, 'index']).as('home')

router
  .on('/sobre')
  .render('pages/information', {
    page: 'about',
    sections: ['project', 'community', 'care', 'development'],
  })
  .as('information.about')
router
  .on('/termos')
  .render('pages/information', {
    page: 'terms',
    sections: ['access', 'content', 'respect', 'removal', 'limits'],
  })
  .as('information.terms')
router
  .on('/privacidade')
  .render('pages/information', {
    page: 'privacy',
    sections: ['data', 'purpose', 'cookies', 'storage', 'control', 'changes'],
  })
  .as('information.privacy')

router
  .post('/language', ({ request, response, session }) => {
    const locale = request.input('locale')
    if (!isSupportedLocale(locale)) return response.badRequest()

    session.put('locale', locale)
    const returnTo = request.input('returnTo')
    const origin = 'https://luka.local'
    const destination =
      typeof returnTo === 'string' && returnTo.startsWith('/') ? URL.parse(returnTo, origin) : null
    const path =
      destination?.origin === origin && !destination.pathname.startsWith('//')
        ? destination.pathname + destination.search
        : '/'
    return response.redirect().status(303).toPath(path)
  })
  .as('language.update')

router
  .group(() => {
    router.get('signup', [controllers.NewAccount, 'create'])
    router.post('signup', [controllers.NewAccount, 'store'])

    router.get('login', [controllers.Session, 'create'])
    router.post('login', [controllers.Session, 'store'])
  })
  .use(middleware.guest())

router
  .group(() => {
    router.on('/dashboard').render('pages/dashboard').as('dashboard')
    router.post('/perfil/avatar', [ImagesController, 'updateAvatar']).as('images.avatar.update')
    router.delete('/perfil/avatar', [ImagesController, 'removeAvatar']).as('images.avatar.remove')
    router
      .post('/videos/:id/thumbnail', [ImagesController, 'updateThumbnail'])
      .as('images.thumbnail.update')
    router
      .delete('/videos/:id/thumbnail', [ImagesController, 'removeThumbnail'])
      .as('images.thumbnail.remove')

    router.post('logout', [controllers.Session, 'destroy'])

    router.get('/perfil', [controllers.Profile, 'show']).as('profile.show')
    router.get('/perfil/videos', [controllers.Profile, 'videos']).as('profile.videos')
    router.patch('/perfil', [controllers.Profile, 'update']).as('profile.update')
    router.post('/perfil/:id/seguir', [controllers.Profile, 'follow']).as('profile.follow')
    router.delete('/perfil/:id/seguir', [controllers.Profile, 'unfollow']).as('profile.unfollow')

    router.post('/videos/uploads', [controllers.Videos, 'startUpload']).as('videos.uploads.start')

    router
      .post('/videos/:id/complete', [controllers.Videos, 'completeUpload'])
      .as('videos.uploads.complete')

    router.get('/videos/upload', [controllers.Videos, 'create']).as('videos.upload')
    router.delete('/videos/:id', [controllers.Videos, 'destroy']).as('videos.destroy')

    router.post('/videos/:id/like', [controllers.Videos, 'like']).as('videos.like')
    router.delete('/videos/:id/like', [controllers.Videos, 'unlike']).as('videos.unlike')
    router
      .post('/videos/:id/comments', [controllers.Videos, 'storeComment'])
      .as('videos.comments.store')
    router
      .delete('/videos/:id/comments/:commentId', [controllers.Videos, 'destroyComment'])
      .as('videos.comments.destroy')
  })
  .use(middleware.auth())

router.get('/perfil/:id', [controllers.Profile, 'publicProfile']).as('profile.public')
router.get('/perfil/:id/videos', [controllers.Profile, 'publicVideos']).as('profile.publicVideos')

router.post('/videos/:id/views', [controllers.Videos, 'recordView']).as('videos.views')

router.get('/videos/:id/watch', [controllers.Videos, 'show']).as('videos.show')

router
  .group(() => {
    router.get('/usuarios', [AdminUsersController, 'index']).as('users.index')
    router.get('/videos', [AdminVideosController, 'index']).as('videos.index')
  })
  .prefix('/admin')
  .as('admin')
  .use(middleware.auth())
  .use(middleware.admin())
