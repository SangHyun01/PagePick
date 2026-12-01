export function parseTotalPages(value: string): number | null | undefined {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!/^\d+$/.test(trimmed)) return undefined;
  const pages = Number(trimmed);
  return pages >= 1 && pages <= 99999 ? pages : undefined;
}

export function spineWidth(pages?: number | null): number {
  if (!pages) return 46;
  if (pages <= 150) return 38;
  if (pages <= 400) return 46;
  return 58;
}
