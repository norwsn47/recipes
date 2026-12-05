/**
 * The single source of truth for the festive season: 1 to 31 December inclusive, by the local date parts of
 * `date`. The Christmas tile, the snowfall and every snow decoration read this. Month is 0-based (11 is December).
 */
export function isFestiveSeason(date: Date): boolean {
  return date.getMonth() === 11
}
