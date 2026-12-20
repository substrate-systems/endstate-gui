export function isYes(answer: string): boolean {
  return ["yes", "yeah", "sure"].includes(answer.trim().toLowerCase());
}
