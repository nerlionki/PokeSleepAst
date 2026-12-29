import { t as translateUi } from '../ui/i18n';
import { editorMemberFields } from '../calc/memberPresets';
import { defaultSkillLevel, defaultTune } from '../calc/member';
import { confirmRemoval } from '#platform/confirm';
import clientDefaults from '../data/client-defaults.resource';
import { cloneData } from '../calc/dataClone';
import { computed, ref, shallowRef, watch } from 'vue';
import { resetPageScroll } from '#platform/pageScroll';
import type { ImportProgress } from '../calc/ocrImportCore';
import { useRoute, useRouter } from 'vue-router';
import { useBoxBrowser } from './useBoxBrowser'
import { NEUTRAL_NATURE } from '../calc/data';
import { cloneMemberDraft } from '../calc/memberDraft';
import { importScreenshotSelection } from '#platform/screenshots';
import { useBoxStore } from '../stores/box';
import type { BoxPokemon, MemberTune, OcrMissingField } from '../types';
import {
    confirmEditedOcrField,
    boxPendingFields
  } from '../calc/ocrCompletion';

export function useBoxPane() {
  const components_pokemon_BoxPane_config_clientDefaults =
    clientDefaults.modules.components_pokemon_BoxPane;

  const route = useRoute();
  const router = useRouter();
  const overviewOpen = computed(() => route.query.boxOverview === '1');
  function openOverview() {
    void router.push({
      path: route.path,
      query: { ...route.query, tab: 'box', boxOverview: '1' }
    });
  }
  function closeOverview() {
    const query = { ...route.query };
    delete query.boxOverview;
    if ('replace' in router && typeof router.replace === 'function')
      void router.replace({ path: route.path, query });
    else void router.push({ path: route.path, query });
  }
  function completeFromOverview(uids: string[]) {
    closeOverview();
    completionQueue.value = uids;
  }
  const box = useBoxStore();
  const picking = shallowRef(
    components_pokemon_BoxPane_config_clientDefaults['pickingInitial']
  );
  const ocrBusy = shallowRef(
    components_pokemon_BoxPane_config_clientDefaults['ocrBusyInitial']
  );
  const ocrMsg = shallowRef(
    components_pokemon_BoxPane_config_clientDefaults['ocrMsgInitial']
  );
  const recentImportUids = shallowRef<string[]>([]);
  const ocrProgress = shallowRef<ImportProgress>(
    cloneData(
      components_pokemon_BoxPane_config_clientDefaults['ocrProgressInitial']
    ) as unknown as ImportProgress
  );
  const browser = useBoxBrowser()
  const filtered = computed(() => browser.filtered)
  const view = computed(() => browser.view)
  watch(() => browser.filters, resetPageScroll, { deep: true })

  interface BoxDraft extends BoxPokemon {
    tune: MemberTune;
  }

  const editing = ref<BoxDraft | null>(
    components_pokemon_BoxPane_config_clientDefaults[
      'editingInitial'
    ] as unknown as BoxDraft | null
  );
  const completionQueue = shallowRef<string[]>(
    cloneData(
      components_pokemon_BoxPane_config_clientDefaults['completionQueueInitial']
    ) as unknown as string[]
  );
  const pendingOcr = computed(() =>
    box.pokemon.filter(
      pokemon => boxPendingFields(pokemon).length
    )
  );
  const completing = computed(() =>
    completionQueue.value
      .map(uid => box.pokemon.find(pokemon => pokemon.uid === uid))
      .find(
        pokemon => pokemon && boxPendingFields(pokemon).length
      )
  );

  function resumeCompletion(pokemon?: BoxPokemon) {
    completionQueue.value = pokemon
      ? [pokemon.uid]
      : pendingOcr.value.map(item => item.uid);
  }

  function persistCompletion(pokemon: BoxPokemon) {
    box.update(pokemon.uid, {
      ...pokemon,
      ocrMissing: pokemon.ocrMissing ?? []
    });
  }

  function saveCompletion(pokemon: BoxPokemon) {
    persistCompletion(pokemon);
    completionQueue.value = completionQueue.value.filter(
      uid => uid !== pokemon.uid
    );
  }

  function pauseCompletion(pokemon: BoxPokemon) {
    persistCompletion(pokemon);
    completionQueue.value = [];
  }

  async function removePokemon(uid: string) {
    if (await confirmRemoval('确认从盒子删除此宝可梦？')) box.remove(uid);
  }

  function blank(pokeId: number): BoxDraft {
    return {
      uid: '',
      pokeId,
      ...editorMemberFields(),
      nature: NEUTRAL_NATURE,
      skillLevel: defaultSkillLevel(pokeId),
      name: '',
      napping: false,
      tune: defaultTune(pokeId)
    };
  }

  async function pickShots() {
    if (ocrBusy.value) return;
    recentImportUids.value = [];
    ocrProgress.value = {
      stage: '请选择截图',
      completed: 0,
      total: 0,
      percent: 0
    };
    ocrBusy.value = true;
    ocrMsg.value = '正在识别…';
    try {
      const result = await importScreenshotSelection(box.pokemon, value => {
        ocrProgress.value = value;
      });
      if (!result) {
        ocrMsg.value = '';
        return;
      }
      const imported = result.accepted.map(pokemon => box.create(pokemon));
      recentImportUids.value = imported.map(pokemon => pokemon.uid);
      completionQueue.value = imported
        .filter(pokemon => boxPendingFields(pokemon).length)
        .map(pokemon => pokemon.uid);
      ocrMsg.value = translateUi(
        '写入 {accepted} 只，跳过 {skipped} 只，丢弃 {discarded} 只',
        {
          accepted: result.accepted.length,
          skipped: result.skipped,
          discarded: result.discarded
        }
      );
    } catch (cause) {
      ocrMsg.value =
        cause instanceof Error ? cause.message : '模型没有加载成功';
    } finally {
      ocrBusy.value = false;
    }
  }

  function pickSpecies(id: number) {
    picking.value = false;
    editing.value = blank(id);
  }

  function confirmEditingField(field: OcrMissingField) {
    if (editing.value)
      editing.value = confirmEditedOcrField(editing.value, field);
  }

  function openEdit(pokemon: BoxPokemon) {
    completionQueue.value = [];
    editing.value = cloneMemberDraft({
      ...pokemon,
      tune: { ...defaultTune(), ...pokemon.tune }
    });
  }

  function save() {
    const draft = editing.value;
    if (!draft) return;
    if (!draft.uid) box.create({ ...draft });
    else
      box.update(draft.uid, { ...draft, ocrMissing: draft.ocrMissing ?? [] });
    editing.value = null;
  }

  const currentUid = shallowRef<string | null>(null);
  const detailOpen = shallowRef(false);
  const current = computed(() => filtered.value.find(row => row.uid === currentUid.value));
  function showDetail(uid: string) {
    if (browser.multi) { browser.toggle(uid); return }
    currentUid.value = uid;
    detailOpen.value = true;
  }
  function closeDetail() { detailOpen.value = false; }
  watch(() => browser.multi, closeDetail)
  function compareIndividual(uid: string) {
    closeDetail();
    void router.push({ path: '/team', query: { tab: 'cmp', uid } });
  }
  watch(current, value => { if (!value) closeDetail(); });

  return {
    ocrBusy,
    ocrProgress,
    overviewOpen,
    closeOverview,
    completeFromOverview,
    openOverview,
    picking,
    pickShots,
    browser, filtered, view, current, detailOpen, showDetail, closeDetail, compareIndividual,
    box,
    ocrMsg,
    recentImportUids,
    pendingOcr,
    boxPendingFields,
    editingPending: computed(() => editing.value ? boxPendingFields(editing.value).length : 0),
    resumeCompletion,
    openEdit,
    removePokemon,
    pickSpecies,
    editing,
    confirmEditingField,
    save,
    completing,
    completionQueue,
    saveCompletion,
    pauseCompletion,
  }
}
