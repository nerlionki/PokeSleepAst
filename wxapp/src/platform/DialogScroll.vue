<template>
  <view class="dialog-scroll-viewport">
    <scroll-view class="dialog-scroll" :scroll-y="true">
      <custom-wrapper><slot /></custom-wrapper>
    </scroll-view>
  </view>
</template>
