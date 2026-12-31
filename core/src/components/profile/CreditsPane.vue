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
  { name: '对门佬、GyKai、miku佬', note: '感谢三位分享 Box 数据，为冲分规划 2.0 的算法验证与迭代优化提供了宝贵的真实样本。', links: [] },
]
</script>
<template>
  <div class="v6-responsive-split">
    <article class="card v6-pane-main v6-section-stack">
      <h3>{{ t('数据来源与致谢') }}</h3>
      <section v-for="source in SOURCES" :key="source.name" class="credit-source">
        <strong>{{ source.name }}</strong>
        <p class="muted">{{ t(source.note) }}</p>
      </section>
    </article>
    <article class="card v6-pane-detail v6-section-stack">
      <h3>{{ t('资料链接') }}</h3>
      <template v-for="source in SOURCES" :key="source.name">
        <section v-if="source.links.length" class="stack">
          <strong>{{ source.name }}</strong>
          <a v-for="link in source.links" :key="link.href" class="credit-link" :href="link.href" target="_blank" rel="noopener noreferrer">
            <span>{{ t(link.label) }}</span><span aria-hidden="true">↗</span>
          </a>
        </section>
      </template>
    </article>
  </div>
</template>
<style scoped>
.credit-source { display: grid; gap: 6px; border-bottom: 1px solid var(--line); padding-bottom: 12px; min-width: 0; }
.credit-source p { overflow-wrap: anywhere; line-height: 1.6; }
.credit-link { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; min-width: 0; min-height: 44px; padding: 8px 0; border-bottom: 1px solid var(--line); overflow-wrap: anywhere; color: var(--sage); }
.credit-link > span:first-child { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
.credit-link > span:last-child { flex: none; }
</style>
