<template>
  <div class="dialog-scroll"><slot /></div>
</template>

<style scoped>
.dialog-scroll { flex: 1 1 auto; min-height: 0; min-width: 0; overflow-x: hidden; overflow-y: auto; overscroll-behavior: contain; scroll-padding-block: 12px; }
</style>
