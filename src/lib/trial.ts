/** Length of the self-serve starter trial granted on every registration. */
export const TRIAL_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface TrialWindow {
  startedAt: Date;
  trialEndsAt: Date;
}

export function trialWindow(from: Date = new Date()): TrialWindow {
  return {
    startedAt: from,
    trialEndsAt: new Date(from.getTime() + TRIAL_DAYS * DAY_MS),
  };
}
