export function displayPercent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

export function displayWoundPart(value: string): string {
  return value.replaceAll('-', ' ');
}
