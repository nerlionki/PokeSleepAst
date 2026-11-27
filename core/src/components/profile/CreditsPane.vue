<script setup lang="ts">
import clientDefaults from '../../data/client-defaults.resource'
import { t } from '../../ui/i18n'

const calculatorNotes = {
  label: '计算器更新说明',
  href: 'https://miaomiao-sleep.pages.dev/updates?version=3.8.0#pokemon',
}

const SOURCES = [
  ...clientDefaults.modules.components_profile_CreditsPane.SOURCES.map(source =>
    source.name === '喵喵'
      ? {
          ...source,
          note: '捕捉刷糖和糖果增强的规划对照，并参考其活动兑换计算器。',
          links: [...source.links, calculatorNotes],
        }
      : source
  ),
  { name: 'bigchi', note: '感谢 bigchi 提供面板概率计算器。', links: [] },
]
</script>
<template>
    <article class="card stack">
      <h3>数据来源与致谢</h3>
      <section v-for="source in SOURCES" :key="source.name" class="source-block">
        <strong>{{ source.name }}</strong>
        <p class="muted">{{ t(source.note) }}</p>
        <p class="source-links">
          <a v-for="link in source.links" :key="link.href" :href="link.href" target="_blank" rel="noopener noreferrer">{{ t(link.label) }}</a>
        </p>
      </section>
    </article>

</template>
