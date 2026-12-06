<script setup lang="ts">
import type { PhotoUploadResponse } from '#shared/schemas/avatar'
const { t, errorText } = useI18n()

/**
 * Pick a photo, pan & zoom it inside the face oval, then upload a 512×512 crop.
 * The server re-encodes it again (256×256 WebP, no EXIF), so the client crop is only a convenience.
 */
const emit = defineEmits<{ uploaded: [photoId: string]; cancel: [] }>()

const OUT = 512
const fileInput = ref<HTMLInputElement | null>(null)
const image = shallowRef<HTMLImageElement | null>(null)
const objectUrl = ref<string | null>(null)
const zoom = ref(1)
const offset = reactive({ x: 0, y: 0 })
const consent = ref(false)
const busy = ref(false)
const error = ref<string | null>(null)

function pick() {
  fileInput.value?.click()
}

function onFile(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  error.value = null
  if (!file.type.startsWith('image/')) {
    error.value = t('cropper.notImage')
    return
  }
  if (objectUrl.value) URL.revokeObjectURL(objectUrl.value)
  objectUrl.value = URL.createObjectURL(file)
  const img = new Image()
  img.onload = () => {
    image.value = img
    zoom.value = 1
    offset.x = 0
    offset.y = 0
  }
  img.onerror = () => (error.value = t('cropper.cannotOpen'))
  img.src = objectUrl.value
}

onBeforeUnmount(() => {
  if (objectUrl.value) URL.revokeObjectURL(objectUrl.value)
})

// The image covers the square frame at zoom 1; offsets are in frame fractions.
const imageStyle = computed(() => {
  const img = image.value
  if (!img) return {}
  const ratio = img.naturalWidth / img.naturalHeight
  const w = ratio >= 1 ? ratio * 100 : 100
  const h = ratio >= 1 ? 100 : 100 / ratio
  return {
    width: `${w * zoom.value}%`,
    height: `${h * zoom.value}%`,
    transform: `translate(calc(-50% + ${offset.x * 100}%), calc(-50% + ${offset.y * 100}%))`,
  }
})

let drag: { id: number; x: number; y: number; ox: number; oy: number; size: number } | null = null
function onPointerDown(e: PointerEvent) {
  if (!image.value) return
  const frame = e.currentTarget as HTMLElement
  frame.setPointerCapture(e.pointerId)
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y, size: frame.clientWidth }
}
function onPointerMove(e: PointerEvent) {
  if (!drag || drag.id !== e.pointerId) return
  offset.x = clampOffset(drag.ox + (e.clientX - drag.x) / drag.size)
  offset.y = clampOffset(drag.oy + (e.clientY - drag.y) / drag.size)
}
function onPointerUp() {
  drag = null
}
function onWheel(e: WheelEvent) {
  zoom.value = Math.min(4, Math.max(1, zoom.value - e.deltaY * 0.002))
}
const clampOffset = (v: number) => Math.max(-1.5, Math.min(1.5, v))

function nudge(dx: number, dy: number) {
  offset.x = clampOffset(offset.x + dx)
  offset.y = clampOffset(offset.y + dy)
}

async function crop(): Promise<Blob> {
  const img = image.value!
  const canvas = document.createElement('canvas')
  canvas.width = OUT
  canvas.height = OUT
  const ctx = canvas.getContext('2d')!
  const ratio = img.naturalWidth / img.naturalHeight
  const w = (ratio >= 1 ? ratio : 1) * OUT * zoom.value
  const h = (ratio >= 1 ? 1 : 1 / ratio) * OUT * zoom.value
  const x = OUT / 2 - w / 2 + offset.x * OUT
  const y = OUT / 2 - h / 2 + offset.y * OUT
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, OUT, OUT)
  ctx.drawImage(img, x, y, w, h)
  return new Promise((resolve, reject) =>
    // WebP where supported, the browser falls back to PNG otherwise (the server re-encodes anyway).
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('crop failed'))), 'image/webp', 0.9),
  )
}

async function upload() {
  if (!image.value || !consent.value) return
  busy.value = true
  error.value = null
  try {
    const form = new FormData()
    form.append('photo', await crop(), 'face.webp')
    form.append('consent', 'true')
    const res = await $fetch<PhotoUploadResponse>('/api/avatars/photos', { method: 'POST', body: form })
    emit('uploaded', res.photoId)
  } catch (err) {
    const data = (err as { data?: { message?: string; data?: { code?: string } } }).data
    error.value = data?.message
      ? errorText({ code: data.data?.code, message: data.message })
      : t('cropper.failed')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="cropper">
    <input
      ref="fileInput"
      type="file"
      accept="image/*"
      class="visually-hidden"
      tabindex="-1"
      @change="onFile"
    />

    <div
      class="cropper__frame"
      :class="{ 'is-empty': !image }"
      data-testid="crop-frame"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerUp"
      @wheel.prevent="onWheel"
    >
      <img
        v-if="image && objectUrl"
        :src="objectUrl"
        alt=""
        class="cropper__img"
        :style="imageStyle"
        draggable="false"
      />
      <button v-else type="button" class="cropper__pick hand" @click="pick">{{ t('cropper.choose') }}</button>
      <span class="cropper__oval" aria-hidden="true" />
    </div>

    <template v-if="image">
      <label class="cropper__zoom">
        <span>{{ t('cropper.zoom') }}</span>
        <input
          v-model.number="zoom"
          type="range"
          min="1"
          max="4"
          step="0.01"
          :aria-label="t('cropper.zoomLabel')"
        />
      </label>
      <div class="cropper__nudge" :aria-label="t('cropper.move')">
        <button type="button" :aria-label="t('cropper.left')" @click="nudge(-0.05, 0)">←</button>
        <button type="button" :aria-label="t('cropper.up')" @click="nudge(0, -0.05)">↑</button>
        <button type="button" :aria-label="t('cropper.down')" @click="nudge(0, 0.05)">↓</button>
        <button type="button" :aria-label="t('cropper.right')" @click="nudge(0.05, 0)">→</button>
        <button type="button" class="hand" @click="pick">{{ t('cropper.another') }}</button>
      </div>
    </template>

    <label class="cropper__consent">
      <input v-model="consent" type="checkbox" />
      <span>{{ t('cropper.consent') }}</span>
    </label>

    <p v-if="error" class="cropper__error" role="alert">{{ error }}</p>

    <div class="cropper__actions">
      <UiButton variant="ghost" size="sm" @click="emit('cancel')">{{ t('cropper.cancel') }}</UiButton>
      <UiButton :disabled="!image || !consent" :loading="busy" :seed="71" @click="upload">{{
        t('cropper.use')
      }}</UiButton>
    </div>
  </div>
</template>

<style scoped lang="scss">
@use 'functions' as f;

.cropper {
  display: grid;
  gap: f.space(3);

  &__frame {
    position: relative;
    width: min(100%, 16rem);
    aspect-ratio: 1;
    margin-inline: auto;
    overflow: hidden;
    touch-action: none;
    cursor: grab;
    background: f.c('surface-2');
    border: 2px solid f.c('line');
    border-radius: 0.5rem;

    &.is-empty {
      cursor: default;
    }
  }

  &__img {
    position: absolute;
    top: 50%;
    left: 50%;
    max-width: none;
    pointer-events: none;
    user-select: none;
  }

  &__pick {
    position: absolute;
    inset: 0;
    z-index: 1;
    font-size: f.font-size('lg');
    color: f.c('text');
    cursor: pointer;
    background: transparent;
    border: 0;
  }

  // Everything outside the face oval is dimmed (same 110:122 proportions as the avatar's face slot).
  &__oval {
    position: absolute;
    inset: 0 5%; // the photo fills the 220×244 face slot: the visible oval is 90% wide, 100% tall
    pointer-events: none;
    border: 3px dashed #fff;
    border-radius: 50%;
    box-shadow: 0 0 0 999px rgb(0 0 0 / 45%);
  }

  &__zoom {
    display: flex;
    gap: f.space(2);
    align-items: center;

    input {
      flex: 1;
      accent-color: var(--marker-blue);
    }
  }

  &__nudge {
    display: flex;
    flex-wrap: wrap;
    gap: f.space(1);
    justify-content: center;

    button {
      min-width: 2.75rem;
      min-height: 2.75rem;
      font: inherit;
      color: f.c('text');
      cursor: pointer;
      background: f.c('surface');
      border: 2px dashed f.c('line');
      border-radius: f.radius('blob');
    }
  }

  &__consent {
    display: flex;
    gap: f.space(2);
    align-items: flex-start;
    font-size: f.font-size('sm');

    input {
      flex: none;
      width: 1.3rem;
      height: 1.3rem;
      margin-top: 0.1rem;
      accent-color: var(--marker-blue);
    }
  }

  &__error {
    margin: 0;
    color: f.c('accent');
  }

  &__actions {
    display: flex;
    gap: f.space(2);
    justify-content: flex-end;
  }
}
</style>
