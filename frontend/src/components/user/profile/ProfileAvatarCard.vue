<template>
  <div class="avatar">
    <div class="avatar-stage">
      <BrandShape shape="cookie9" tone="solid" size="100%" class="avatar-shape">
        <img v-if="avatarPreviewUrl" data-testid="profile-avatar-preview" :src="avatarPreviewUrl" :alt="displayName" />
        <span v-else class="ritel-number-display" aria-hidden="true">{{ avatarInitial }}</span>
      </BrandShape>
      <label class="avatar-upload" :title="t('profile.avatar.uploadAction')">
        <input data-testid="profile-avatar-file-input" type="file" accept="image/*" class="sr-only" :aria-label="t('profile.avatar.uploadAction')" :disabled="avatarSaving" @change="handleAvatarFileChange" />
        <BrandShape shape="clover8" tone="dot" :size="38"><Icon name="image" size="md" aria-hidden="true" /></BrandShape>
      </label>
    </div>
    <div v-if="avatarDraft" class="flex flex-wrap justify-center gap-1">
      <button data-testid="profile-avatar-save" type="button" class="btn btn-primary btn-sm" :disabled="avatarSaving" @click="saveAvatar(avatarDraft)">{{ t('common.save') }}</button>
      <button type="button" class="btn btn-ghost btn-sm" :disabled="avatarSaving" @click="avatarDraft = ''">{{ t('common.cancel') }}</button>
    </div>
    <button v-else-if="user?.avatar_url?.trim()" data-testid="profile-avatar-delete" type="button" class="btn btn-danger btn-sm" :disabled="avatarSaving" @click="saveAvatar('')">{{ t('profile.avatar.deleteAction') }}</button>
  </div>
</template>

<script setup lang="ts">
import BrandShape from '@/components/brand/BrandShape.vue'
import Icon from '@/components/icons/Icon.vue'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { userAPI } from '@/api'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import type { User } from '@/types'
import { profileEmail } from './profileIdentity'
import { extractApiErrorMessage } from '@/utils/apiError'

const props = defineProps<{ user: User | null }>()

const { t } = useI18n()
const authStore = useAuthStore()
const appStore = useAppStore()

const targetAvatarUploadBytes = 20 * 1024
const avatarScaleSteps = [1, 0.92, 0.84, 0.76, 0.68, 0.6, 0.52, 0.44, 0.36]
const avatarQualitySteps = [0.92, 0.84, 0.76, 0.68, 0.6, 0.52, 0.44, 0.36]
const avatarDraft = ref('')
const avatarSaving = ref(false)

const displayName = computed(() => props.user?.username?.trim() || profileEmail(props.user) || t('profile.user'))
const avatarInitial = computed(() => Array.from(displayName.value)[0]?.toUpperCase() || 'U')
const avatarPreviewUrl = computed(() => avatarDraft.value.trim() || props.user?.avatar_url?.trim() || '')

watch(
  () => props.user?.avatar_url,
  () => {
    avatarDraft.value = ''
  }
)

function normalizeUploadedAvatar(value: string): string | null {
  const normalized = value.trim()
  if (!normalized) {
    return null
  }

  if (!/^data:image\/[a-zA-Z0-9.+-]+;base64,/i.test(normalized)) {
    appStore.showError(t('profile.avatar.uploadRequired'))
    return null
  }

  return normalized
}

function readFileAsDataURL(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '')
    reader.onerror = () => reject(reader.error ?? new Error('avatar_read_failed'))
    reader.readAsDataURL(file)
  })
}

function loadImage(dataURL: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error(t('profile.avatar.readFailed')))
    image.src = dataURL
  })
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error(t('profile.avatar.compressFailed')))
        return
      }
      resolve(blob)
    }, type, quality)
  })
}

async function compressAvatarFile(file: File): Promise<File> {
  const sourceDataURL = await readFileAsDataURL(file)
  const image = await loadImage(sourceDataURL)
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error(t('profile.avatar.compressFailed'))
  }

  for (const scale of avatarScaleSteps) {
    const width = Math.max(1, Math.round(image.naturalWidth * scale))
    const height = Math.max(1, Math.round(image.naturalHeight * scale))
    canvas.width = width
    canvas.height = height
    ctx.clearRect(0, 0, width, height)
    ctx.drawImage(image, 0, 0, width, height)

    for (const quality of avatarQualitySteps) {
      const blob = await canvasToBlob(canvas, 'image/webp', quality)
      if (blob.size <= targetAvatarUploadBytes) {
        const fileName = file.name.replace(/\.[^.]+$/, '') || 'avatar'
        return new File([blob], `${fileName}.webp`, { type: 'image/webp' })
      }
    }
  }

  throw new Error(t('profile.avatar.compressTooLarge'))
}

async function prepareAvatarUpload(file: File): Promise<File> {
  if (!file.type.startsWith('image/')) {
    throw new Error(t('profile.avatar.invalidType'))
  }
  if (file.type === 'image/gif') {
    if (file.size > targetAvatarUploadBytes) {
      throw new Error(t('profile.avatar.gifTooLarge'))
    }
    return file
  }
  if (file.size <= targetAvatarUploadBytes) {
    return file
  }
  return compressAvatarFile(file)
}

async function handleAvatarFileChange(event: Event) {
  const input = event.target as HTMLInputElement | null
  const file = input?.files?.[0]
  if (input) {
    input.value = ''
  }
  if (!file) {
    return
  }

  try {
    const preparedFile = await prepareAvatarUpload(file)
    const dataURL = await readFileAsDataURL(preparedFile)
    const normalized = normalizeUploadedAvatar(dataURL)
    if (!normalized) {
      return
    }
    avatarDraft.value = normalized
  } catch (error: unknown) {
    appStore.showError(extractApiErrorMessage(error, t('common.error')))
  }
}

async function saveAvatar(value: string) {
  if (avatarSaving.value) return
  const avatar = value ? normalizeUploadedAvatar(value) : ''
  if (avatar === null) return
  const owner = props.user?.id
  avatarSaving.value = true
  try {
    const updated = await userAPI.updateProfile({ avatar_url: avatar })
    if (authStore.user?.id !== owner) return
    authStore.user = updated
    avatarDraft.value = ''
    appStore.showSuccess(t(avatar ? 'profile.avatar.saveSuccess' : 'profile.avatar.deleteSuccess'))
  } catch (error: unknown) {
    if (authStore.user?.id === owner) appStore.showError(extractApiErrorMessage(error, t('common.error')))
  } finally {
    avatarSaving.value = false
  }
}
</script>

<style scoped>
.avatar { display: grid; grid-template-columns: minmax(0, 1fr); width: var(--avatar-size, 112px); justify-items: center; gap: 6px; }
.avatar-stage { position: relative; width: 100%; aspect-ratio: 1; }
.avatar-shape { overflow: hidden; font-size: calc(var(--avatar-size, 112px) * .42); }
.avatar-shape img { width: 100%; height: 100%; object-fit: cover; }
.avatar-upload { position: absolute; display: grid; place-items: center; width: 44px; height: 44px; right: -8px; bottom: -6px; cursor: pointer; transition: transform var(--ritel-move-slow); }
.avatar > .btn, .avatar .btn-sm { max-width: 100%; padding-inline: 6px; white-space: normal; }
@media (hover: hover) and (prefers-reduced-motion: no-preference) {
  .avatar-upload:hover { transform: rotate(45deg); }
  .avatar-upload:hover :deep(svg) { transform: rotate(-45deg); }
  .avatar-upload :deep(svg) { transition: transform var(--ritel-move-slow); }
}
.avatar-upload:focus-within { outline: 3px solid var(--ritel-focus); outline-offset: 2px; border-radius: 50%; }
</style>
