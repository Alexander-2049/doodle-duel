<script setup lang="ts">
import type { PublicParticipant } from '#shared/schemas/room'
import type { LiveDrawing } from '~/composables/useLiveDrawings'

/** The projector's live wall: every player's canvas as a taped polaroid, sized to fill any screen. */
const props = defineProps<{
  players: PublicParticipant[]
  drawings: Map<string, LiveDrawing>
  /** Host moderation: drawings hidden in this round, and whether this screen may hide/show them. */
  hidden?: ReadonlySet<string>
  moderate?: boolean
  busy?: ReadonlySet<string>
}>()
const emit = defineEmits<{ moderate: [participantId: string, hide: boolean] }>()
const isHidden = (p: PublicParticipant) => !!props.hidden?.has(p.id)

const el = ref<HTMLElement | null>(null)
const grid = useFitGrid(
  el,
  computed(() => props.players.length),
  { gap: 18, captionPx: 44 },
)
const now = ref(performance.now())
let id: ReturnType<typeof setInterval> | undefined
onMounted(() => (id = setInterval(() => (now.value = performance.now()), 300)))
onBeforeUnmount(() => clearInterval(id))

const isActive = (p: PublicParticipant) => now.value - (props.drawings.get(p.id)?.activeAt ?? -1e9) < 900
const strokeCount = (p: PublicParticipant) => props.drawings.get(p.id)?.strokes.length ?? 0
const { t } = useI18n()
</script>

<template>
  <div ref="el" class="wall" data-testid="live-wall">
    <TransitionGroup
      tag="ul"
      name="wall"
      class="wall__grid"
      :style="{ gridTemplateColumns: `repeat(${grid.cols}, ${grid.tile}px)` }"
    >
      <li
        v-for="p in players"
        :key="p.id"
        class="wall__item"
        :class="{ 'is-active': isActive(p), 'is-offline': !p.connected, 'is-hidden': isHidden(p) }"
        :style="{ '--tilt': `${seededBetween(p.id, -2.5, 2.5)}deg` }"
        :aria-label="t('host.wallItem', { name: p.nickname, n: strokeCount(p) })"
      >
        <div class="wall__paper">
          <DrawingThumb :drawing="drawings.get(p.id)" />
          <span v-if="isHidden(p)" class="hidden-note hand">🙈 {{ t('moderation.hidden') }}</span>
          <ModerateButton
            v-if="moderate && strokeCount(p) > 0"
            :hidden="isHidden(p)"
            :busy="busy?.has(p.id)"
            :label="t(isHidden(p) ? 'moderation.showOf' : 'moderation.hideOf', { name: p.nickname })"
            @toggle="emit('moderate', p.id, !isHidden(p))"
          />
          <span v-if="strokeCount(p) === 0" class="wall__empty hand" aria-hidden="true">{{
            t('host.thinking')
          }}</span>
        </div>
        <div class="wall__caption">
          <AvatarImage
            :avatar="p.avatar"
            :mood="isActive(p) ? 'focused' : 'neutral'"
            size="2.2rem"
            :idle="false"
          />
          <span class="wall__name hand">{{ p.nickname }}</span>
          <span class="wall__pencil" aria-hidden="true">✏️</span>
        </div>
      </li>
    </TransitionGroup>
  </div>
</template>

<style scoped lang="scss">
@use 'functions' as f;
@use 'mixins' as m;

.wall {
  width: 100%;
  min-width: 0;
  height: 100%;
  min-height: 0;
  overflow: hidden;

  &__grid {
    display: grid;
    gap: 18px;
    place-content: center;
    height: 100%;
    padding: 0;
    margin: 0;
    list-style: none;
  }

  &__item {
    display: grid;
    gap: 4px;
    transform: rotate(var(--tilt));
    transition:
      transform f.duration('base') f.ease('bounce'),
      opacity f.duration('slow');

    &.is-active {
      transform: rotate(0deg) scale(1.02);
    }

    &.is-offline {
      opacity: 0.5;
    }
  }

  &__paper {
    position: relative;
    box-sizing: border-box;
    padding: 6px;
    background: #fffdf8;
    box-shadow: 0 10px 20px -12px f.c('shadow');

    @include m.tape(-3deg, 3.5rem);
  }

  &__empty {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    font-size: 1.3rem;
    color: #a39f97;
  }

  &__caption {
    display: flex;
    gap: 6px;
    align-items: center;
    height: 38px;
    min-width: 0;
  }

  &__name {
    flex: 1;
    overflow: hidden;
    font-size: 1.3rem;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__pencil {
    opacity: 0;
    transition: opacity f.duration('fast');
  }

  &__item.is-active &__pencil {
    opacity: 1;
    animation: scribble 0.35s ease-in-out infinite alternate;
  }

  @include m.reduced-motion {
    &__item.is-active &__pencil {
      animation: none;
    }
  }
}

@keyframes scribble {
  from {
    transform: translate(-2px, 1px) rotate(-12deg);
  }

  to {
    transform: translate(2px, -1px) rotate(8deg);
  }
}

.wall-enter-active {
  animation: drop-in f.duration('slow') f.ease('bounce');
}

.wall-move {
  transition: transform f.duration('slow') f.ease('emphasized');
}

@keyframes drop-in {
  from {
    opacity: 0;
    transform: translateY(-2rem) rotate(-10deg) scale(0.8);
  }
}

.is-hidden :deep(canvas) {
  filter: blur(10px) grayscale(1);
  opacity: 0.4;
}

.hidden-note {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 0.5rem;
  font-size: 1.2rem;
  color: #5d6068;
  text-align: center;
  pointer-events: none;
}
</style>
