export function parseTotalPages(value: string): number | null | undefined {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!/^\d+$/.test(trimmed)) return undefined;
  const pages = Number(trimmed);
  return pages >= 1 && pages <= 99999 ? pages : undefined;
}

export function spineWidth(): number {
  return 46;
}
