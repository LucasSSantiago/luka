import { requestJson } from './http.js'

export default function userProfile() {
  return {
    draftName: '',
    saving: false,
    error: '',
    success: '',
    videoCountLabel: '',
    videosUnavailable: '',
    videosError: false,
    videosLoading: false,
    previousOverflow: '',
    updateUrl: '',
    videosUrl: '',
    isOwnProfile: false,
    profileName: '',
    following: false,
    followingBusy: false,
    followError: '',
    followMessage: '',
    followUrl: '',

    init() {
      this.isOwnProfile = this.$el.dataset.ownProfile === 'true'
      this.profileName = this.$el.dataset.name
      if (this.isOwnProfile) {
        this.$store.currentUser.fullName = this.profileName
        this.$store.currentUser.initials = this.$el.dataset.initials
      }
      this.draftName = this.profileName
      this.following = this.$el.dataset.following === 'true'
      this.followUrl = this.$el.dataset.followUrl
      this.videoCountLabel = this.$el.dataset.videoCountLabel
      this.videosUnavailable = this.$el.dataset.videosUnavailable
      this.videosError = this.$el.dataset.videosError === 'true'
      this.updateUrl = this.$el.dataset.updateUrl
      this.videosUrl = this.$el.dataset.videosUrl
    },

    get nameInvalid() {
      return !this.draftName.trim()
    },

    get canSave() {
      const name = this.draftName.trim()
      return (
        this.isOwnProfile &&
        !this.saving &&
        name.length > 0 &&
        name.length <= 255 &&
        name !== this.$store.currentUser.fullName
      )
    },

    openEditor() {
      if (!this.isOwnProfile) return
      this.draftName = this.$store.currentUser.fullName
      this.error = ''
      this.success = ''
      this.previousOverflow = document.body.style.overflow
      document.body.style.overflow = 'hidden'
      this.$refs.dialog.showModal()
      this.$nextTick(() => this.$refs.nameInput.focus())
    },

    closeEditor() {
      if (this.saving) return
      this.$refs.dialog.close()
    },

    editorClosed() {
      this.draftName = this.$store.currentUser.fullName
      this.error = ''
      document.body.style.overflow = this.previousOverflow
      this.$refs.editButton.focus()
    },

    trapFocus(event) {
      const controls = [
        ...this.$refs.dialog.querySelectorAll(
          'input:not([type="hidden"]):not([disabled]), button:not([disabled])'
        ),
      ]
      const first = controls[0]
      const last = controls.at(-1)
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last?.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first?.focus()
      }
    },

    async saveProfile() {
      if (!this.canSave) return
      this.saving = true
      this.error = ''

      try {
        const user = await requestJson(
          this.updateUrl,
          { fullName: this.draftName.trim() },
          this.$refs.editForm.elements.namedItem('_csrf').value,
          'PATCH'
        )
        this.$store.currentUser.fullName = user.fullName
        this.$store.currentUser.initials = user.initials
        this.profileName = user.fullName
        this.success = this.$el.dataset.profileSaved
        this.$refs.dialog.close()
      } catch (error) {
        this.error = error instanceof Error ? error.message : this.$el.dataset.profileSaveError
      } finally {
        this.saving = false
      }
    },

    async toggleFollow() {
      if (this.isOwnProfile || this.followingBusy) return
      this.followingBusy = true
      this.followError = ''
      this.followMessage = ''
      try {
        const result = await requestJson(
          this.followUrl,
          {},
          this.$refs.followForm.elements.namedItem('_csrf').value,
          this.following ? 'DELETE' : 'POST'
        )
        this.following = result.following
        this.followMessage = this.following ? this.$el.dataset.followed : this.$el.dataset.unfollowed
      } catch (error) {
        this.followError =
          error instanceof Error ? error.message : this.$el.dataset.followError
      } finally {
        this.followingBusy = false
      }
    },

    async reloadVideos() {
      if (this.videosLoading) return
      this.videosLoading = true
      try {
        const result = await requestJson(this.videosUrl, undefined, '', 'GET')
        // The authenticated endpoint renders escaped Edge components, like the initial page.
        this.$refs.videosContent.innerHTML = result.html
        this.videoCountLabel = result.countLabel
        this.videosError = false
      } catch {
        this.videosError = true
      } finally {
        this.videosLoading = false
      }
    },
  }
}
