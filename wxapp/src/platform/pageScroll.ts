import Taro from '@tarojs/taro'

export function resetPageScroll() {
  void Taro.pageScrollTo({ scrollTop: 0, duration: 0 }).catch(() => {})
}

export function scrollToGallery(id: string) {
  Taro.nextTick(() => {
    void Taro.pageScrollTo({ selector: '#' + id, offsetTop: -104, duration: 0 }).catch(resetPageScroll)
  })
}
