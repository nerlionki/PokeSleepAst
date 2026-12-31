<script lang="ts">
import { createPageShare } from '../../platform/share'
export default createPageShare('data')
</script>
<script setup lang="ts">
import { usePageScroll } from '@tarojs/taro'
import { pageScrollLocks } from '../../platform/pageScrollLock'
import { recordPageScroll } from '../../platform/router'
import ResourceLoading from '../../generated/components/shared/ResourceLoading.vue'
import { useResourcePage } from '../../platform/resourcePage'
usePageScroll(({ scrollTop }) => recordPageScroll('data', scrollTop))
const { ready, Content } = useResourcePage(() => import(/* webpackChunkName: "feature-data/content" */ './content.vue'))
</script>
<template><page-meta :page-style="pageScrollLocks.has('data') ? 'overflow: hidden;' : ''" /><Content v-if="ready" /><ResourceLoading v-else /></template>
