import initImageUpload from './image_upload.js'
import initVideoViews from './video_views.js'
import Alpine from 'alpinejs'
import initVideoUpload from './video_upload.js'
import initVideoInteractions from './video_interactions.js'
import userProfile from './profile.js'

Alpine.store('currentUser', { fullName: null, initials: null })
Alpine.data('userProfile', userProfile)

Alpine.data('alert', function () {
  return {
    isVisible: false,
    dismiss() {
      this.isVisible = false
    },
    init() {
      setTimeout(() => {
        this.isVisible = true
      }, 80)
      setTimeout(() => {
        this.dismiss()
      }, 5000)
    },
  }
})

Alpine.data('themeToggle', function () {
  return {
    theme: 'light',
    init() {
      this.theme = this.$el.dataset.initialTheme || 'light'
    },
    toggle() {
      const next = this.theme === 'dark' ? 'light' : 'dark'
      this.theme = next
      document.documentElement.setAttribute('data-theme', next)
      document.cookie = `app_theme=${next}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`
    },
  }
})

initImageUpload()
initVideoUpload()
initVideoInteractions()
initVideoViews()

Alpine.start()
