<script setup lang="ts">
import type { Hud } from '#shared/schemas/ws'

/**
 * Tech HUD for the presentation (spec J6): live numbers from the server, once per second, with sparklines
 * of the last minute. Toggled with the H key (remembered in localStorage).
 */
const props = defineProps<{ hud: Hud | null }>()

const HISTORY = 60
const history = reactive({ in: [] as number[], out: [] as number[], db: [] as number[] })
watch(
  () => props.hud,
  (h) => {
    if (!h) return
    for (const [key, value] of [
      ['in', h.wsInPerSec],
      ['out', h.wsOutPerSec],
      ['db', h.dbWritesPerSec],
    ] as const) {
      history[key].push(value)
      if (history[key].length > HISTORY) history[key].shift()
    }
  },
)

/** SVG polyline points for a series, scaled to its own maximum. */
function spark(series: number[], w = 80, h = 18): string {
  if (series.length < 2) return ''
  const max = Math.max(1, ...series)
  return series
    .map((v, i) => `${((i / (HISTORY - 1)) * w).toFixed(1)},${(h - (v / max) * (h - 2) - 1).toFixed(1)}`)
    .join(' ')
}

const uptime = computed(() => {
  const s = props.hud?.uptimeSec ?? 0
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h ? `${h}h ${m}m` : `${m}m ${s % 60}s`
})

const { t } = useI18n()
const rows = computed(() => {
  const h = props.hud
  return [
    {
      key: 'online',
      label: t('hud.online'),
      value: h ? `${h.online}` : '–',
      hint: h ? t('hud.sockets', { n: h.connections }) : '',
    },
    { key: 'in', label: t('hud.wsIn'), value: h ? `${h.wsInPerSec}` : '–', series: history.in },
    { key: 'out', label: t('hud.wsOut'), value: h ? `${h.wsOutPerSec}` : '–', series: history.out },
    { key: 'db', label: t('hud.db'), value: h ? `${h.dbWritesPerSec}` : '–', series: history.db },
    { key: 'rtt', label: t('hud.rtt'), value: h?.avgRttMs != null ? `${h.avgRttMs} ms` : '–' },
    { key: 'phase', label: t('hud.phase'), value: h ? t(`hud.phases.${h.phase}`) : '–' },
    {
      key: 'proc',
      label: t('hud.server'),
      value: h ? `${h.memoryMb} MB` : '–',
      hint: h ? t('hud.serverHint', { rooms: h.rooms, uptime: uptime.value }) : '',
    },
  ]
})
</script>

<template>
  <aside class="hud" aria-label="Tech HUD" data-testid="tech-hud">
    <p class="hud__title">
      <span class="hud__dot" :class="{ 'is-live': hud }" aria-hidden="true" />
      {{ t('hud.title') }} <kbd>H</kbd>
    </p>
    <dl class="hud__grid">
      <div v-for="r in rows" :key="r.key" class="hud__row">
        <dt>{{ r.label }}</dt>
        <dd>
          <strong>{{ r.value }}</strong>
          <svg v-if="r.series" class="hud__spark" viewBox="0 0 80 18" aria-hidden="true">
            <polyline :points="spark(r.series)" />
          </svg>
          <small v-if="r.hint">{{ r.hint }}</small>
        </dd>
      </div>
    </dl>
  </aside>
</template>

<style scoped lang="scss">
@use 'functions' as f;

.hud {
  padding: f.space(2) f.space(3);
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: f.font-size('sm');
  color: #d8f5dd;
  background: rgb(20 28 24 / 88%);
  border-radius: f.radius('sm');
  box-shadow: 0 10px 24px -14px rgb(0 0 0 / 60%);

  &__title {
    display: flex;
    gap: f.space(2);
    align-items: center;
    margin: 0 0 f.space(1);
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.08em;

    kbd {
      padding: 0 0.35em;
      font: inherit;
      border: 1px solid currentcolor;
      border-radius: 3px;
      opacity: 0.7;
    }
  }

  &__dot {
    width: 0.6em;
    height: 0.6em;
    background: #888;
    border-radius: 50%;

    &.is-live {
      background: #4ade80;
      animation: blink 1s steps(2) infinite;
    }
  }

  &__grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(12.5rem, 1fr));
    gap: 0.15rem f.space(4);
    margin: 0;
  }

  &__row {
    display: flex;
    gap: f.space(2);
    align-items: baseline;
    justify-content: space-between;
    min-width: 0;

    dt {
      white-space: nowrap;
      opacity: 0.7;
    }

    dd strong {
      min-width: 4ch; // numbers change every second; their width must not move the sparkline
      font-variant-numeric: tabular-nums;
    }

    dd {
      display: flex;
      gap: f.space(1);
      align-items: center;
      margin: 0;
      white-space: nowrap;
    }

    strong {
      font-variant-numeric: tabular-nums;
    }

    small {
      opacity: 0.6;
    }
  }

  &__spark {
    width: 4.5em;
    height: 1em;

    polyline {
      fill: none;
      stroke: #4ade80;
      stroke-width: 1.5;
    }
  }
}

@keyframes blink {
  to {
    opacity: 0.3;
  }
}

@media (prefers-reduced-motion: reduce) {
  .hud__dot.is-live {
    animation: none;
  }
}
</style>
