import { isBugMode } from './runtimeConfig';

/** Planted defects for manual-testing training, all behind one switch (APP_BUG_MODE). */
export type BugId = 'B17' | 'B18' | 'B19' | 'B20' | 'B21' | 'B22' | 'B23' | 'B24' | 'B25' | 'B26' | 'B27';

/** Whether the planted defect `id` is active: every one is, exactly when bug mode is on. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const bugOn = (_id: BugId): boolean => isBugMode();
