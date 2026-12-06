import { requestJson } from './http.js'

function uploadFile(url, file, labels, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()

    xhr.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100))
      }
    })

    xhr.addEventListener('load', () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve()
      } else {
        reject(new Error(labels.azureRejected.replace('STATUS', String(xhr.status))))
      }
    })

    xhr.addEventListener('error', () => {
      reject(new Error(labels.uploadNetwork))
    })

    xhr.addEventListener('timeout', () => {
      reject(new Error(labels.uploadTimeout))
    })

    xhr.addEventListener('abort', () => {
      reject(new Error(labels.uploadAborted))
    })

    xhr.open('PUT', url)
    xhr.timeout = 15 * 60 * 1000
    xhr.setRequestHeader('x-ms-blob-type', 'BlockBlob')
    xhr.setRequestHeader('x-ms-version', '2023-11-03')
    xhr.setRequestHeader('Content-Type', 'video/mp4')
    xhr.send(file)
  })
}

export default function initVideoUpload() {
  const form = document.querySelector('#video-upload-form')

  if (!form) return

  const labels = form.dataset
  const button = form.querySelector('button[type="submit"]')
  const message = form.querySelector('#upload-message')
  const progress = form.querySelector('#upload-progress')
  const progressContainer = form.querySelector('#upload-progress-container')
  const csrfToken = form.querySelector('input[name="_csrf"]').value

  let busy = false
  let completed = false

  form.addEventListener('submit', async (event) => {
    event.preventDefault()

    if (busy || completed) return

    busy = true
    button.disabled = true
    form.setAttribute('aria-busy', 'true')
    progress.value = 0
    progressContainer.hidden = true
    message.textContent = ''

    try {
      const file = form.elements.namedItem('videoFile').files[0]

      if (!file || !file.name.toLowerCase().endsWith('.mp4')) {
        throw new Error(labels.selectMp4)
      }

      if (file.size <= 0 || file.size > 250_000_000) {
        throw new Error(labels.fileSize)
      }

      message.textContent = labels.authorizeUpload

      const authorization = await requestJson(
        form.action,
        {
          title: form.elements.namedItem('title').value,
          description: form.elements.namedItem('description').value.trim() || null,
          originalFilename: file.name,
          contentType: file.type || 'video/mp4',
          sizeBytes: file.size,
        },
        csrfToken
      )

      progressContainer.hidden = false
      message.textContent = labels.uploading

      await uploadFile(authorization.uploadUrl, file, labels, (percentage) => {
        progress.value = percentage
        message.textContent = labels.uploadPercent.replace('PERCENT', String(percentage))
      })

      message.textContent = labels.confirmingUpload

      const completeUrl = form.dataset.completeUrl.replace(
        'VIDEO_ID',
        encodeURIComponent(authorization.videoId)
      )

      const result = await requestJson(completeUrl, {}, csrfToken)

      if (result.status !== 'ready') {
        throw new Error(labels.unconfirmedUpload)
      }

      completed = true
      progress.value = 100
      message.textContent = labels.uploaded
      window.location.assign(
        form.dataset.watchUrl.replace('VIDEO_ID', encodeURIComponent(authorization.videoId))
      )
    } catch (error) {
      message.textContent = error instanceof Error ? error.message : labels.uploadError
    } finally {
      busy = false
      button.disabled = completed
      form.setAttribute('aria-busy', 'false')
    }
  })

  button.disabled = false
}
