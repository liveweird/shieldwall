/** Count slots from front to back for a valid roster size and requested rank count. */
export function formationRankWidths(
  memberCount: number,
  rankCount: number,
  shape?: 'wedge',
): number[] {
  if (shape !== 'wedge') {
    const width = Math.floor(memberCount / rankCount);
    const extra = memberCount % rankCount;
    return Array.from({ length: rankCount }, (_, rank) => width + Number(rank < extra));
  }

  const extra = memberCount - rankCount;
  const totalWeight = (rankCount * (rankCount + 1)) / 2;
  const widths = Array.from(
    { length: rankCount },
    (_, rank) => 1 + Math.floor((extra * (rank + 1)) / totalWeight),
  );
  const remainder = memberCount - widths.reduce((total, width) => total + width, 0);
  for (let rank = rankCount - 1; rank >= rankCount - remainder; rank -= 1) widths[rank] += 1;
  return widths;
}
