import { Preferences } from '@capacitor/preferences'

export async function loadJson<T>(key: string, fallback: T, strict = false): Promise<T> {
  try {
    const { value } = await Preferences.get({ key })
    return value !== null ? JSON.parse(value) as T : fallback
  }
  catch (error) {
    if (strict) throw error
    return fallback
  }
}

export async function saveJson(key: string, value: unknown): Promise<void> {
  await Preferences.set({ key, value: JSON.stringify(value) })
}

export async function clearKey(key: string): Promise<void> {
  await Preferences.remove({ key })
}
