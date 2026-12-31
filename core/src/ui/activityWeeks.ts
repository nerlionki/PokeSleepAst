import { offsetActivityDate } from '../calc/activities'
import type { ActivityAnnouncement, ActivityBonusArea, ActivityEncounterUp } from '../resources/activityArchive'

type Period = Pick<ActivityAnnouncement, 'startsOn' | 'endsOn'>
export type ActivityWeek = Period & { id: 'first' | 'second'; label: string }

export function activityWeeks(event: Period): ActivityWeek[] {
  if (offsetActivityDate(event.startsOn, 14) !== event.endsOn) return []
  const middle = offsetActivityDate(event.startsOn, 7)
  return [
    { id: 'first', label: '第1周', startsOn: event.startsOn, endsOn: middle },
    { id: 'second', label: '第2周', startsOn: middle, endsOn: event.endsOn },
  ]
}

// Dates in the archive are game days. Both event and bonus end dates are exclusive.
export function weeklyAreas(areas: ActivityBonusArea[], week?: ActivityWeek) {
  if (!week) return areas
  return areas.flatMap(area => {
    const groups = area.groups.flatMap(group => {
      const items = group.items.filter(item =>
        (!item.startsOn || item.startsOn < week.endsOn) && (!item.endsOn || item.endsOn > week.startsOn))
      return items.length ? [{ ...group, items }] : []
    })
    return groups.length ? [{ ...area, groups }] : []
  })
}

function weekFromLabel(label = '') {
  if (/第[1一][周週]|1週目|week 1\b/i.test(label)) return 'first'
  if (/第[2二][周週]|2週目|week 2\b|second sunday/i.test(label)) return 'second'
}

export function weeklyUps(groups: ActivityEncounterUp[], week?: ActivityWeek) {
  return week ? groups.filter(group => {
    const target = weekFromLabel(group.label)
    return !target || target === week.id
  }) : groups
}

// Early archived events sometimes contain only the original announcement sections.
export function archivedWeekSections(record?: ActivityAnnouncement, week?: ActivityWeek) {
  if (!week || !record?.bonusSections) return []
  const areas = record.bonusGroups ?? []
  if (areas.some(area => area.groups.some(group => group.items.some(item => item.startsOn || item.endsOn)))) return []
  return record.bonusSections.filter(section => {
    const target = weekFromLabel(section.title)
    return target ? target === week.id : !areas.length && /^All Days/i.test(section.title)
  })
}
