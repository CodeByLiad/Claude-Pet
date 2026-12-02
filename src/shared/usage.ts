// Usage limits, as Claude Code reports them to the status line (`rate_limits` in its stdin JSON).
// The status line script writes this to usageFile(); the pet reads it.
export interface UsageWindow {
  usedPercentage: number; // 0-100
  resetsAt: number; // Unix epoch milliseconds
}
export interface Usage {
  fiveHour: UsageWindow | null;
  sevenDay: UsageWindow | null;
  updated: number; // epoch ms when the status line last wrote it
}
