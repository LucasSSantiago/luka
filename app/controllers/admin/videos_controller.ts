import Video from '#models/video'
import type { HttpContext } from '@adonisjs/core/http'

export default class VideosController {
  async index({ request, view, response }: HttpContext) {
    const requestedPage = Number(request.input('page', 1))
    const searchInput = request.input('search', '')
    const search = typeof searchInput === 'string' ? searchInput.trim().slice(0, 200) : ''
    const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1

    const videos = await Video.query()
      .select('id', 'title', 'userId', 'status', 'createdAt')
      .preload('user', (query) => query.select('id', 'fullName'))
      .if(search, (query) => {
        query.where((matchingVideos) => {
          matchingVideos
            .where('title', 'like', `%${search}%`)
            .orWhereHas('user', (author) => author.where('full_name', 'like', `%${search}%`))
        })
      })
      .orderBy('id', 'desc')
      .paginate(page, 5)

    videos.baseUrl('/admin/videos')
    videos.queryString({ search })
    response.header('Cache-Control', 'no-store')

    return view.render('pages/admin/videos', { videos, search })
  }
}
