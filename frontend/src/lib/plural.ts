/** "1 stop", "2 stops". Pass `many` when adding an "s" is not enough. */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}
