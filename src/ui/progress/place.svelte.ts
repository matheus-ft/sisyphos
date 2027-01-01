import type { StrengthRange } from '../../metrics/e1rm';
import type { VolumeWindow } from '../../metrics/weekly';

/** What the lifter chose on Progress, kept while a session opened from it is looked at. */
export const place = $state<{
  /** The lift of Strength and Labours; null for the one trained last. */
  lift: string | null;
  range: StrengthRange;
  /** The Body view's period; null until chosen, when the data decides. */
  period: VolumeWindow | null;
}>({ lift: null, range: '6M', period: null });
