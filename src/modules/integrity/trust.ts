export interface IntegrityCounts {
  tabSwitches: number;
  blurs: number;
  pastes: number;
  gazeFlags: number;
}

/**
 * Trust score 0-100 from the stored proctoring counts. An indicator with
 * evidence, never an automatic fail (PRD 6). Starts at 100 and loses points per signal.
 */
export function trustScoreFrom(c: IntegrityCounts): number {
  const penalty = 15 * c.tabSwitches + 5 * c.blurs + 10 * c.pastes + 2 * c.gazeFlags;
  return Math.min(100, Math.max(0, Math.round(100 - penalty)));
}
