const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

const positiveInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0

const date = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value

const time = (value: unknown): value is string =>
  typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)

export function validateFriendshipMiles(value: unknown, itemIds: ReadonlySet<number>) {
  const isMileage = (row: unknown): row is { miles: number; itemId: number | null } =>
    record(row) && positiveInteger(row.miles) &&
    (row.itemId === null || (positiveInteger(row.itemId) && itemIds.has(row.itemId)))
  const isReward = (row: unknown): row is { miles: number; itemId: number | null; quantity: number } =>
    record(row) && positiveInteger(row.quantity) && isMileage(row)

  if (!record(value) || value.schemaVersion !== 1 ||
    !positiveInteger(value.hitMultiplier) || !positiveInteger(value.standardLaps) ||
    !Array.isArray(value.biscuits) || !value.biscuits.length ||
    !value.biscuits.every(row => isMileage(row) && row.itemId !== null) ||
    new Set(value.biscuits.map(row => row.itemId)).size !== value.biscuits.length ||
    !Array.isArray(value.rewards) || !value.rewards.length || !value.rewards.every(isReward) ||
    value.rewards.some((row, index, rows) => index > 0 && row.miles <= rows[index - 1].miles) ||
    !isReward(value.bonusReward) ||
    !record(value.reset) || !positiveInteger(value.reset.month) || value.reset.month > 12 ||
    !date(value.reset.firstDate) || !time(value.reset.time) ||
    !record(value.launchGift) || !date(value.launchGift.startDate) || !time(value.launchGift.startTime) ||
    !record(value.source) || !date(value.source.publishedOn) ||
    typeof value.source.gameVersion !== 'string' || !/^\d+\.\d+\.\d+$/.test(value.source.gameVersion) ||
    typeof value.source.url !== 'string' || !/^https:\/\/www\.pokemonsleep\.net\/zh\/news\/\d+\/$/.test(value.source.url)
  ) throw new Error('友好哩程资料无效')
}
