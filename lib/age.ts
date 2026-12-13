/** Whole years between a YYYY-MM-DD date of birth and today (same rule as the prototype). */
export function age(dob: string, now = new Date()): number {
  const b = new Date(dob + "T12:00");
  let a = now.getFullYear() - b.getFullYear();
  if (now < new Date(now.getFullYear(), b.getMonth(), b.getDate())) a--;
  return a;
}
