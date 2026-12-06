<script setup lang="ts">
import type { SiteStats } from '#shared/schemas/gallery'

/** Site-wide numbers for the last 30 days, computed by MongoDB aggregation pipelines (`GET /api/stats`). */
const { t, prompt: localizedPrompt, locale } = useI18n()
useHead({ title: () => t('stats.pageTitle') })
const { data: stats, error } = await useFetch<SiteStats>('/api/stats')

const dayName = (day: string) =>
  new Intl.DateTimeFormat(locale.value, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`))
</script>

<template>
  <div class="stats">
    <header>
      <h1 class="stats__title hand">{{ t('stats.title') }}</h1>
      <p class="stats__lead">{{ t('stats.lead') }}</p>
    </header>

    <p v-if="error" class="stats__error" role="alert">{{ t('stats.unavailable') }}</p>

    <template v-else-if="stats">
      <section class="stats__numbers" :aria-label="t('gallery.numbers')" data-testid="site-numbers">
        <UiCard
          v-for="(n, key, i) in {
            games: stats.games,
            finishedGames: stats.finishedGames,
            players: stats.players,
            drawings: stats.drawings,
            votes: stats.votes,
          }"
          :key="key"
          padding="sm"
          class="stats__number"
          :tilt="((i % 3) - 1) * 1.2"
        >
          <strong>{{ n }}</strong>
          <span class="hand">{{ t(`stats.${key}`, { n }) }}</span>
        </UiCard>
      </section>

      <div class="stats__tables">
        <section>
          <h2 class="stats__h2 hand">{{ t('stats.perDay') }}</h2>
          <table class="stats__table">
            <thead>
              <tr>
                <th scope="col">{{ t('stats.day') }}</th>
                <th scope="col" class="num">{{ t('gallery.stat.drawings', { n: 2 }) }}</th>
                <th scope="col" class="num">{{ t('gallery.stat.votes', { n: 2 }) }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="d in stats.perDay" :key="d.day">
                <td>{{ dayName(d.day) }}</td>
                <td class="num">{{ d.drawings }}</td>
                <td class="num">{{ d.votes }}</td>
              </tr>
            </tbody>
          </table>
        </section>

        <section>
          <h2 class="stats__h2 hand">{{ t('stats.topPrompts') }}</h2>
          <ol v-if="stats.topPrompts.length" class="stats__prompts">
            <li v-for="p in stats.topPrompts" :key="p.prompt">
              <span class="hand">{{ localizedPrompt(p.prompt) }}</span>
              <span class="stats__muted">{{ t('stats.inGames', { n: p.games }) }}</span>
            </li>
          </ol>
          <p v-else class="stats__muted">{{ t('stats.nothingYet') }}</p>
        </section>
      </div>
    </template>
  </div>
</template>

<style scoped lang="scss">
@use 'functions' as f;

.stats {
  display: grid;
  gap: f.space(5);
  width: 100%;
  max-width: 60rem;
  margin-inline: auto;

  &__title {
    margin: 0;
    font-size: f.font-size('3xl');
  }

  &__lead,
  &__muted {
    margin: 0;
    color: f.c('text-muted');
  }

  &__numbers {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr));
    gap: f.space(3);
  }

  &__number {
    display: grid;
    gap: f.space(1);

    strong {
      font-size: f.font-size('2xl');
      font-variant-numeric: tabular-nums;
    }

    span {
      font-size: f.font-size('lg');
    }
  }

  &__tables {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr));
    gap: f.space(5);
  }

  &__h2 {
    margin: 0 0 f.space(2);
    font-size: f.font-size('xl');
  }

  &__table {
    width: 100%;
    border-collapse: collapse;

    th,
    td {
      padding: 0.35rem 0.5rem;
      text-align: left;
      border-bottom: 1px dashed color-mix(in srgb, f.c('line') 35%, transparent);
    }

    th {
      font-size: f.font-size('sm');
      color: f.c('text-muted');
    }

    .num {
      font-variant-numeric: tabular-nums;
      text-align: right;
    }
  }

  &__prompts {
    display: grid;
    gap: f.space(2);
    padding-left: 1.4rem;
    margin: 0;

    li {
      display: flex;
      flex-wrap: wrap;
      gap: 0.6rem;
      align-items: baseline;
      justify-content: space-between;
      font-size: f.font-size('lg');
    }
  }
}
</style>
