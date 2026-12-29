import { onMounted, onScopeDispose, shallowRef } from 'vue'
import Taro, { useDidShow } from '@tarojs/taro'
import type { ViewportSize } from '../../../core/src/ui/responsive'

const keyboardRestoreDelay = 350
let keyboardHeight = 0
let fullWindow = Taro.getWindowInfo()
let activeInput: symbol | undefined
let blurTimer: ReturnType<typeof setTimeout> | undefined
let restoreTimer: ReturnType<typeof setTimeout> | undefined
let openingUntil = 0
let restoreUntil = 0
let keyboardWindowHeight: number | undefined

function measure(info: typeof fullWindow): ViewportSize {
  const height = keyboardHeight ? info.windowHeight : fullWindow.windowHeight
  const openingHeight = activeInput && !restoreUntil && keyboardWindowHeight != null ? info.windowHeight : height
  return {
    width: info.windowWidth,
    height,
    visibleHeight: keyboardHeight ? Math.min(height, Math.max(0, fullWindow.windowHeight - keyboardHeight)) : openingHeight,
    visibleTop: 0,
    safeLeft: info.safeArea?.left ?? 0,
    safeRight: Math.max(0, info.screenWidth - (info.safeArea?.right ?? info.screenWidth)),
    // Native navigation and tab bars are already outside windowHeight.
    safeBottom: Math.max(0, height - (info.safeArea?.bottom ?? height)),
  }
}

const viewport = shallowRef(measure(fullWindow))
let subscribers = 0
export function currentViewport() { return viewport.value }

export function refreshViewport() {
  updateViewport(Taro.getWindowInfo())
}

function updateViewport(info: typeof fullWindow, resized = false) {
  if (info.windowWidth !== fullWindow.windowWidth) {
    fullWindow = info
    keyboardWindowHeight = undefined
    restoreUntil = 0
  } else if (keyboardHeight || (activeInput && !restoreUntil &&
    (Date.now() < openingUntil || keyboardWindowHeight != null))) {
    if (info.windowHeight < fullWindow.windowHeight) keyboardWindowHeight = info.windowHeight
  } else {
    // A delayed resize can still contain the last keyboard-contracted height.
    const settled = Date.now() >= restoreUntil
    const restored = info.windowHeight >= fullWindow.windowHeight
    const newSize = resized && info.windowHeight !== keyboardWindowHeight
    if (!restoreUntil || (settled && (restored || newSize))) {
      fullWindow = info
      keyboardWindowHeight = undefined
      restoreUntil = 0
    } else if (!settled && !restored) {
      keyboardWindowHeight = info.windowHeight
    }
  }
  viewport.value = measure(info)
}

function windowResized({ size }: { errMsg?: string; size?: { windowWidth: number; windowHeight: number } }) {
  if (!size) return
  const info = { ...Taro.getWindowInfo(), ...size }
  // A restored window also confirms dismissal when the focused input keeps its focus.
  if ((keyboardHeight || keyboardWindowHeight != null) && info.windowWidth === fullWindow.windowWidth &&
    viewport.value.visibleHeight < fullWindow.windowHeight && info.windowHeight >= fullWindow.windowHeight) {
    keyboardChanged({ height: 0 })
  }
  updateViewport(info, true)
}

function keyboardChanged(event: { height: number }) {
  if (!event.height) {
    if (!restoreUntil && (keyboardHeight || keyboardWindowHeight != null)) restoreViewport()
    return
  }
  if (!activeInput || event.height === keyboardHeight) return
  keyboardHeight = event.height
  clearTimeout(restoreTimer)
  restoreUntil = 0
  refreshViewport()
}

function restoreViewport() {
  keyboardHeight = 0
  openingUntil = 0
  clearTimeout(restoreTimer)
  restoreUntil = Date.now() + keyboardRestoreDelay
  refreshViewport()
  restoreTimer = setTimeout(refreshViewport, keyboardRestoreDelay)
}

export function releaseViewportKeyboard() {
  activeInput = undefined
  clearTimeout(blurTimer)
  if (!restoreUntil && (keyboardHeight || keyboardWindowHeight != null)) restoreViewport()
  openingUntil = 0
}

export function useKeyboardInput() {
  const input = Symbol('keyboardInput')

  function focus({ detail }: { detail: number | { height?: number } }) {
    clearTimeout(blurTimer)
    activeInput = input
    if (!keyboardHeight && !restoreUntil) openingUntil = Date.now() + keyboardRestoreDelay
    // Only the native focus payload carries a keyboard height.
    if (typeof detail === 'object' && detail?.height) keyboardChanged({ height: detail.height })
  }

  function blur() {
    if (activeInput !== input) return
    activeInput = undefined
    // Moving focus to another native input should leave the keyboard open.
    blurTimer = setTimeout(() => keyboardChanged({ height: 0 }), 80)
  }

  function heightChanged(event: { detail: { height: number } }) {
    if (activeInput === input) keyboardChanged(event.detail)
  }

  onScopeDispose(blur)
  return { focus, blur, heightChanged }
}

export function useViewport() {
  let mounted = false
  onMounted(() => {
    mounted = true
    if (subscribers++ === 0) {
      Taro.onWindowResize(windowResized)
      Taro.onKeyboardHeightChange(keyboardChanged)
    }
    refreshViewport()
  })
  useDidShow(refreshViewport)
  onScopeDispose(() => {
    if (mounted && --subscribers === 0) {
      Taro.offWindowResize(windowResized)
      Taro.offKeyboardHeightChange(keyboardChanged)
      clearTimeout(blurTimer)
      clearTimeout(restoreTimer)
      activeInput = undefined
      keyboardHeight = 0
      keyboardWindowHeight = undefined
      openingUntil = 0
      restoreUntil = 0
    }
  })
  return viewport
}
