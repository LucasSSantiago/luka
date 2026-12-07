import sharp from 'sharp'

export class InvalidImageError extends Error {}

export default class ImageService {
  async prepare(path: string, kind: 'avatar' | 'thumbnail') {
    try {
      const image = sharp(path, { limitInputPixels: 20_000_000, failOn: 'warning' })
      const metadata = await image.metadata()
      if (!['jpeg', 'png', 'webp'].includes(metadata.format ?? '') || (metadata.pages ?? 1) > 1) {
        throw new InvalidImageError()
      }
      return await image
        .rotate()
        .resize(kind === 'avatar' ? 512 : 1280, kind === 'avatar' ? 512 : 720, { fit: 'cover' })
        .webp({ quality: 82 })
        .toBuffer()
    } catch {
      throw new InvalidImageError()
    }
  }
}
