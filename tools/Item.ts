/**
 * One thing this repo has an opinion about. `mac status` prints the items that
 * aren't ok, and `mac apply` calls `fix` on them. Both use the same inspection,
 * so status always describes exactly what apply would do.
 */
export interface Item {
  label: string;
  ok: boolean;
  /** What is different, or what to do about it. */
  detail?: string;
  /** Absent when the item needs a decision or a step only a person can take. */
  fix?: () => void;
  /**
   * Whether `fix` uses sudo. "must" is skipped without a password, and "may" is
   * tried anyway.
   */
  password?: "may" | "must";
  /** Process to restart once the area is done. */
  restart?: string;
}
