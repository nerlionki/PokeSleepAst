<script setup lang="ts">
import UiIconButton from '../../generated/components/shared/UiIconButton.vue'
import { t as translateUi, teamName } from '../../../../core/src/ui/i18n';
import PokeSprite from '../../generated/components/shared/PokeSprite.vue';
import TeamRosterPane from '../../generated/components/team/TeamRosterPane.vue';
import TeamEditorFields from '../../generated/components/team/TeamEditorFields.vue'
import Dialog from '#platform/Dialog.vue'
import { computed, watch } from 'vue'
import { useDataPaneLayout } from '../../../../core/src/composables/useDataPaneLayout'
import { useTeamsPane } from '../../../../core/src/composables/useTeamsPane'

const {
  editing,
  creating,
  create,
  save,
  teams,
  roster,
  member,
  navigate,
  removeTeam,
  team,
  cancel,
} = useTeamsPane()
const { containerId, wide, layoutStyle, refresh } = useDataPaneLayout()
const active = computed(() => teams.value.find(item => item.id === roster.activeTeamId))
watch([editing, creating], () => { void refresh() }, { flush: "post" })
</script>

<template>
  <view :id="containerId" class="v6-section-stack teams-pane">
    <template v-if="!editing">
      <div :class="{ 'v6-responsive-split': wide }" :style="layoutStyle">
      <div class="v6-pane-main v6-section-stack">
      <button class="btn sage team-create" type="button" aria-haspopup="dialog" @click="create">
        ＋ {{ translateUi('新建队伍') }}
      </button>
      <p v-if="!teams.length" class="muted">
        {{ translateUi('还没有队伍，先从盒子选择或添加自定义宝可梦。') }}
      </p>
      <article
        v-for="item in teams"
        :key="item.id"
        class="card team-entry"
        :class="{ selected: roster.activeTeamId === item.id }"
      >
        <button
          type="button"
          class="team-select stack"
          :aria-pressed="roster.activeTeamId === item.id"
          @click="roster.selectTeam(item.id)"
        >
          <div class="row team-list-name"><strong>{{ teamName(item.name) }}</strong><span v-if="roster.activeTeamId === item.id" class="chip">{{ translateUi('已选中') }}</span></div>
          <div class="team-slot-icons">
            <div v-for="(uid, index) in item.slots" :key="index" class="team-position">
              <PokeSprite
                v-if="uid && member(uid, item.customs)"
                :id="member(uid, item.customs)!.pokeId"
                :ribbon-hours="
                  member(uid, item.customs)?.tune?.ribbonHours ??
                  item.tunes[uid]?.ribbonHours
                "
              />
              <span v-else class="team-empty-icon" :aria-label="translateUi('空位')">–</span>
            </div>
          </div>
          <div class="row team-list-count"><span>{{ translateUi('成员') }}</span><b>{{ item.slots.filter(uid => uid && member(uid, item.customs)).length }} / 5</b></div>
        </button>
        <div class="v6-toolbar team-entry-actions">
          <button
            type="button"
            class="btn sage"
            @click="navigate('detail', item.id)"
          >
            {{ translateUi('详情') }}
          </button>
          <button type="button" class="btn ghost" @click="removeTeam(item.id)">
            {{ translateUi('删除队伍') }}
          </button>
        </div>
      </article>
        <p class="muted">{{ translateUi('点击计算本队产量') }}</p>
      </div>
      <div v-if="!creating && active" class="v6-pane-detail v6-section-stack">
        <TeamRosterPane :key="active.id + '-summary'" summary-only />
      </div>
      </div>
    </template>
    <template v-else-if="team">
      <div class="row team-editor-header">
        <UiIconButton icon="back" :label="translateUi('返回队伍')" @click="cancel" />
        <h2>{{ translateUi('队伍详情') }}</h2>
      </div>
      <TeamEditorFields :team="team" with-production />
      <button class="btn ghost" type="button" @click="removeTeam(team.id)">
        {{ translateUi('删除队伍') }}
      </button>
    </template>
    <Dialog v-if="creating && team" :title="translateUi('新建队伍')" @close="cancel">
      <TeamEditorFields :team="team" />
      <p v-if="roster.error" class="amber" role="alert">{{ translateUi(roster.error) }}</p>
      <template #footer>
        <button class="btn sage" type="button" @click="save">{{ translateUi('保存队伍') }}</button>
      </template>
    </Dialog>
    <p v-if="roster.error && !creating" class="amber" role="alert">
      {{ translateUi(roster.error) }}
    </p>
  </view>
</template>

<style>
  .teams-pane .team-entry {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
  }
  .teams-pane .team-entry.selected {
    border-color: var(--line);
  }
  .teams-pane .team-select {
    flex: 1;
    min-width: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--text);
    font: inherit;
    text-align: left;
  }
  .teams-pane .team-entry-actions {
    flex-shrink: 0;
  }
  .teams-pane .team-editor-header {
    flex-wrap: wrap;
  }
  .teams-pane .team-editor-header h2 {
    flex: 1;
    min-width: 0;
  }
  .teams-pane .team-entry .row {
    flex-wrap: wrap;
  }

.team-create { width: 100%; min-height: 46px; }
.team-list-name .chip { color:var(--sage); background:rgba(127,206,192,.12); }
.team-list-count b { color:var(--sage); }
.team-position { display:flex; justify-content:center; align-items:center; height:64px; padding:4px; box-sizing:border-box; min-width:0; border:1px solid var(--line); border-radius:14px; overflow:hidden; }
.team-position .team-empty-icon { color:var(--sage); font-size:24px; font-weight:bold; }
.teams-pane .team-entry { flex-direction: column; align-items: stretch; min-width: 0; }
.team-entry .team-list-name { justify-content:flex-start; gap:12px; }
.team-entry .team-list-count { justify-content:space-between; }
.team-entry .team-slot-icons { display:grid; gap:7px; grid-template-columns:repeat(5,minmax(0,1fr)); width:100%; margin:4px 0; }

.teams-pane .team-entry-actions { width: 100%; }
.teams-pane .team-entry-actions > button { flex: 1 1 100px; min-height: 44px; }
</style>
