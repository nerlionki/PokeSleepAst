<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import Dialog from '#platform/Dialog.vue'
import { confirmRemoval } from '#platform/confirm'
import { pokeById, SUBSKILLS } from '../../calc/data'
import { boxLabel } from '../../calc/boxFilter'
import { evolutionFamilyIds } from '../../calc/evolution'
import { SUBSKILL_GATES } from '../../calc/member'
import { checkRecruitmentPanel, type PanelMatch } from '../../calc/panelProbability'
import { useBoxStore } from '../../stores/box'
import { usePanelPlans } from '../../stores/panelPlans'
import { gameText, t } from '../../ui/i18n'

const props = defineProps<{ recentImportUids: readonly string[]; collapseActions?: boolean }>()
const router = useRouter()
const box = useBoxStore()
const store = usePanelPlans()
const open = ref(false)
const selected = ref(0)
const uid = ref('')
const wishSelection = computed({ get: () => selected.value, set: (id: number) => select(id) })
const groupLabels = { all: '全部满足', minimum: '至少满足', exclude: '全部排除' } as const
const matchLabels: Record<PanelMatch, string> = { match: '符合', miss: '不符合', pending: '待确认' }

onMounted(() => void store.hydrate())

const wishes = computed(() => Object.keys(store.wishes).map(Number).sort((a, b) => a - b))
const families = computed(() => new Map(wishes.value.map(id => [id, evolutionFamilyIds(id)])))
const members = computed(() => box.pokemon.filter(row => families.value.get(selected.value)?.has(row.pokeId)))
const member = computed(() => members.value.find(row => row.uid === uid.value))
const wish = computed(() => store.wishes[selected.value])
const species = computed(() => pokeById(selected.value))
const result = computed(() => member.value && wish.value && species.value
  ? checkRecruitmentPanel(species.value, member.value, wish.value) : undefined)
const recent = computed(() => {
  const ids = new Set(props.recentImportUids)
  return box.pokemon.flatMap(row => {
    if (!ids.has(row.uid)) return []
    return wishes.value.flatMap(id => {
      if (!families.value.get(id)?.has(row.pokeId)) return []
      const target = pokeById(id)
      const wish = store.wishes[id]
      return target && wish ? [{ row, target, status: checkRecruitmentPanel(target, row, wish).status }] : []
    })
  })
})

function select(id: number, individual = '') {
  selected.value = id
  uid.value = individual || members.value.find(row => row.pokeId === id)?.uid || members.value[0]?.uid || ''
}

function show() {
  select(wishes.value[0] ?? 0)
  open.value = true
}

function review(id: number, individual: string) {
  select(id, individual)
  open.value = true
}

function openPanel() {
  open.value = false
  void router.push({ path: '/plan', query: { tab: 'panel', ...(selected.value ? { recruitment: String(selected.value) } : {}) } })
}

async function remove() {
  const id = selected.value
  if (!await confirmRemoval('移除这条招募心愿？')) return
  if (await store.removeWish(id) && selected.value === id) select(wishes.value[0] ?? 0)
}

const skillName = (id: string) => gameText(SUBSKILLS.find(skill => skill.id === id)?.name ?? id)
</script>

<template>
  <div v-show="!collapseActions || recent.length" class="stack">
    <div v-show="!collapseActions" class="row">
      <slot />
      <button class="btn ghost" type="button" :disabled="!store.ready" @click="show">{{ t('招募心愿单') }}</button>
    </div>
    <div v-if="recent.length" class="card stack" aria-live="polite">
      <strong>{{ t('本次导入的招募核对') }}</strong>
      <button v-for="{ row, target, status } in recent" :key="`${row.uid}/${target.id}`" class="btn ghost" type="button"
        @click="review(target.id, row.uid)">
        {{ gameText(boxLabel(row)) }} · {{ t('招募目标') }} {{ gameText(target.name) }} · {{ t(matchLabels[status]) }}
      </button>
    </div>
    <Dialog v-if="open" :title="t('招募心愿单')" @close="open = false">
      <div class="stack">
        <p v-if="store.ready" class="muted">{{ t('心愿名额 {count}/{limit}', { count: store.wishCount, limit: store.wishLimit }) }}</p>
        <p v-if="store.storageError" role="alert" class="amber">{{ t('面板概率设置未能读取或保存') }}</p>
        <p v-else-if="!store.ready" class="muted">{{ t('正在读取心愿单…') }}</p>
        <template v-else-if="wishes.length">
          <label class="field">
            <span>{{ t('招募目标') }}</span>
            <select v-model.number="wishSelection">
              <option v-for="id in wishes" :key="id" :value="id">{{ gameText(pokeById(id)?.name) || '#' + id }}</option>
            </select>
          </label>
          <p v-if="!species" class="muted">{{ t('当前资料中没有匹配的宝可梦。') }}</p>
          <template v-else-if="members.length">
            <label class="field">
              <span>{{ t('从 Box 带入') }}</span>
              <select v-model="uid">
                <option v-for="row in members" :key="row.uid" :value="row.uid">{{ gameText(boxLabel(row)) }} · Lv.{{ row.level }}</option>
              </select>
            </label>
            <div v-if="result && wish" class="stack">
              <strong>{{ t(matchLabels[result.status]) }}</strong>
              <span v-if="wish.allowUpgrade" class="muted">{{ t('计入副技能种子升级') }}</span>
              <div v-if="result.nature" class="stack">
                <span>{{ t('性格') }} · {{ t(matchLabels[result.nature]) }}</span>
                <span class="muted">{{ wish.natures?.map(name => gameText(name)).join('、') || '—' }}</span>
              </div>
              <div v-if="result.ingredient" class="stack">
                <span>{{ t('食材组合') }} · {{ t(matchLabels[result.ingredient]) }}</span>
                <span class="muted">{{ wish.ingredients.join(' / ') }}</span>
              </div>
              <div v-for="({ group, status }, index) in result.skills" :key="index" class="stack">
                <span>Lv.{{ SUBSKILL_GATES[group.fromSlot] }}–{{ SUBSKILL_GATES[group.throughSlot] }} ·
                  {{ t(groupLabels[group.mode]) }}<template v-if="group.mode === 'minimum'"> {{ group.minimum }}</template>
                  · {{ t(matchLabels[status]) }}</span>
                <span class="muted">{{ group.skills.map(skillName).join('、') }}</span>
              </div>
              <p v-if="result.skills.length > 1 && result.combinedSkills === 'miss' && result.skills.every(row => row.status === 'match')" class="amber">
                {{ t('副技能条件无法同时满足。') }}
              </p>
            </div>
          </template>
          <p v-else class="muted">{{ t('Box 中还没有这条进化链上的个体。') }}</p>
        </template>
        <p v-else class="muted">{{ t('在面板概率设好条件后，即可保存招募心愿。') }}</p>
      </div>
      <template #footer>
        <div class="row">
          <button type="button" class="btn" :disabled="!store.ready || (!!selected && !species)" @click="openPanel">
            {{ t(selected ? '编辑心愿' : '打开面板概率') }}
          </button>
          <button v-if="selected" type="button" class="btn ghost" @click="remove">{{ t('移除心愿') }}</button>
        </div>
      </template>
    </Dialog>
  </div>
</template>
