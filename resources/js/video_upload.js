import { uploadImage, validateImage } from './image_upload.js'
import { requestJson } from './http.js'

function getFileError(file, labels) {
  if (!file || !file.name.toLowerCase().endsWith('.mp4')) return labels.selectMp4
  if (file.size <= 0 || file.size > 250_000_000) return labels.fileSize
  return ''
}

function formatFileSize(size) {
  const [value, unit] =
    size >= 1_000_000
      ? [size / 1_000_000, 'megabyte']
      : size >= 1000
        ? [size / 1000, 'kilobyte']
        : [size, 'byte']
  return new Intl.NumberFormat(document.documentElement.lang, {
    style: 'unit',
    unit,
    maximumFractionDigits: 1,
  }).format(value)
}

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
  const fileInput = form.elements.namedItem('videoFile')
  const chooseButton = form.querySelector('#choose-video-button')
  const picker = form.querySelector('#video-picker')
  const selectedVideo = form.querySelector('#selected-video')
  const fileName = form.querySelector('#selected-video-name')
  const fileSize = form.querySelector('#selected-video-size')
  const uploadIcon = form.querySelector('#video-picker-upload-icon')
  const fileIcon = form.querySelector('#video-picker-file-icon')
  const submitLabel = button.textContent.trim()
  const controls = [
    fileInput,
    chooseButton,
    button,
    form.elements.namedItem('title'),
    form.elements.namedItem('description'),
    form.elements.namedItem('thumbnail'),
  ]

  let busy = false
  let completed = false
  let uploadedVideo = null

  function setMessage(value, tone = 'info') {
    message.textContent = value
    message.hidden = !value
    message.dataset.tone = tone
    message.setAttribute('role', tone === 'error' ? 'alert' : 'status')
    message.setAttribute('aria-live', tone === 'error' ? 'assertive' : 'polite')
  }

  function showFileError(error) {
    picker.dataset.invalid = String(Boolean(error))
    fileInput.setAttribute('aria-invalid', String(Boolean(error)))
    setMessage(error, error ? 'error' : 'info')
  }

  chooseButton.addEventListener('click', () => fileInput.click())
  picker.addEventListener('click', (event) => {
    if (event.target.closest('button, input, label') || chooseButton.disabled) return
    chooseButton.focus()
  })
  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0]
    const error = file ? getFileError(file, labels) : ''
    selectedVideo.hidden = !file
    fileName.textContent = file?.name || ''
    fileSize.textContent = file ? formatFileSize(file.size) : ''
    chooseButton.textContent = file ? labels.changeVideo : labels.chooseVideo
    uploadIcon.hidden = Boolean(file)
    fileIcon.hidden = !file
    picker.dataset.selected = String(Boolean(file) && !error)
    progressContainer.hidden = true
    progress.value = 0
    showFileError(error)
  })

  form.addEventListener('submit', async (event) => {
    event.preventDefault()

    if (busy || completed) return

    const file = fileInput.files[0]
    const fileError = getFileError(file, labels)
    if (fileError) {
      showFileError(fileError)
      chooseButton.focus()
      return
    }

    const thumbnail = form.elements.namedItem('thumbnail').files[0]
    if (thumbnail) {
      try {
        validateImage(thumbnail, labels.imageInvalid)
      } catch (error) {
        setMessage(error.message, 'error')
        return
      }
    }

    busy = true
    controls.forEach((control) => {
      control.disabled = true
    })
    button.textContent = labels.uploading
    form.setAttribute('aria-busy', 'true')
    progress.value = 0
    progressContainer.hidden = true
    setMessage('')

    try {
      setMessage(labels.authorizeUpload)

      const payload = {
        title: form.elements.namedItem('title').value,
        description: form.elements.namedItem('description').value.trim() || null,
        originalFilename: file.name,
        contentType: file.type || 'video/mp4',
        sizeBytes: file.size,
      }
      const signature = JSON.stringify(payload)
      const reuseUpload = uploadedVideo?.file === file && uploadedVideo.signature === signature
      const authorization = reuseUpload
        ? uploadedVideo.authorization
        : await requestJson(form.action, payload, csrfToken)

      progressContainer.hidden = false
      if (!reuseUpload) {
        setMessage(labels.uploading)
        await uploadFile(authorization.uploadUrl, file, labels, (percentage) => {
          progress.value = percentage
          setMessage(labels.uploadPercent.replace('PERCENT', String(percentage)))
        })
        uploadedVideo = { file, signature, authorization }
      }
      progress.value = 100

      if (thumbnail) {
        setMessage(labels.savingThumbnail)
        await uploadImage(
          form.dataset.thumbnailUrl.replace('VIDEO_ID', encodeURIComponent(authorization.videoId)),
          thumbnail,
          csrfToken,
          labels.imageInvalid
        )
      }

      setMessage(labels.confirmingUpload)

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
      setMessage(labels.uploaded, 'success')
      window.location.assign(
        form.dataset.watchUrl.replace('VIDEO_ID', encodeURIComponent(authorization.videoId))
      )
    } catch (error) {
      setMessage(error instanceof Error ? error.message : labels.uploadError, 'error')
    } finally {
      busy = false
      controls.forEach((control) => {
        control.disabled = completed
      })
      button.textContent = submitLabel
      form.setAttribute('aria-busy', 'false')
    }
  })

  button.disabled = false
}
