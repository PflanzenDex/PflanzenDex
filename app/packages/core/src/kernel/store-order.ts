// The order of the readings (US-ACH-05, US-WAC-03). `MeasurementStore.list` answers newest first, and of one day the
// reading recorded last comes first. Pure; no I/O.

/**
 * The readings oldest first: by date, and of one day in the order they were recorded (the first recorded comes first).
 * Takes the store's order, newest first with the day's last recorded reading first, and does not change it. The reverse
 * copy is sorted stably by date, so each day keeps its recorded order and the first of the first day is the start.
 */
export function oldestFirst<T extends { readonly date: string }>(newestFirst: readonly T[]): T[] {
  return [...newestFirst].reverse().sort((a, b) => a.date.localeCompare(b.date));
}
