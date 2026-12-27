import { imageAsset, verifiedImage } from '../../../core/src/resources/imagePolicy'
export { localImage, publicImage } from '../../../core/src/resources/imagePolicy'

const pending = new Map<string, Promise<string>>()
const verified = new Set<string>()
export function resolveImagePath(src: string): Promise<string> {
  const item = imageAsset(src)
  if (!item) return Promise.reject(new Error('图片未列入资源清单'))
  if (!pending.has(src)) {
    const task = (async () => {
      const fs = wx.getFileSystemManager()
      const directory = `${wx.env.USER_DATA_PATH}/sleepast-remote-images`
      const path = `${directory}/${item.sha256}${item.path.slice(item.path.lastIndexOf('.'))}`
      if (verified.has(path)) { try { fs.accessSync(path); return path } catch { verified.delete(path) } }
      const intact = (file: string) => {
        try {
          const bytes = new Uint8Array(fs.readFileSync(file) as ArrayBuffer)
          return verifiedImage(item, bytes)
        } catch { return false }
      }
      if (!intact(path)) {
        const temp = await new Promise<string>((resolve, reject) => wx.downloadFile({ url: src, timeout: 5000,
          success: result => result.statusCode === 200 ? resolve(result.tempFilePath) : reject(new Error('图片下载失败')), fail: reject }))
        try {
          if (!intact(temp)) throw new Error('图片校验失败')
          try { fs.mkdirSync(directory, true) } catch { fs.accessSync(directory) }
          fs.copyFileSync(temp, path + '.tmp')
          fs.renameSync(path + '.tmp', path)
        } finally { try { fs.unlinkSync(temp) } catch { /* temporary file cleanup is optional */ } }
      }
      verified.add(path)
      return path
    })().finally(() => pending.delete(src))
    pending.set(src, task)
  }
  return pending.get(src)!
}
