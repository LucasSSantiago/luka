import { middleware } from '#start/kernel'
import { controllers } from '#generated/controllers'
import router from '@adonisjs/core/services/router'
const AdminUsersController = () => import('#controllers/admin/users_controller')
const AdminVideosController = () => import('#controllers/admin/videos_controller')

router.get('/', [controllers.Videos, 'index']).as('home')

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
