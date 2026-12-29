import Taro from '@tarojs/taro'

export async function measureBoxRows(id: string): Promise<number[]> {
  await new Promise<void>(resolve => Taro.nextTick(resolve))
  return new Promise(resolve => {
    const query = Taro.createSelectorQuery()
    query.selectAll('#' + id + ' .box-window-row').boundingClientRect()
    query.exec(results => {
      const rects = results?.[0] as { height: number }[] | undefined
      resolve(rects?.map(rect => rect.height) ?? [])
    })
  })
}

export function boxScrollOffset(event: { detail: { scrollTop: number } }) {
  return event.detail.scrollTop
}
