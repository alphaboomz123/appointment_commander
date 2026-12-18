// =============================================================================
// Recharts click-entry accessors
// =============================================================================

/**
 * Read a datum field from the entry Recharts passes to a graphical item's
 * `onClick`.
 *
 * Recharts has shipped the clicked datum both spread onto the entry and nested
 * under `payload`, depending on version and chart type. Accept either shape
 * and never throw on anything else, so a drill-down can only ever fire with a
 * real value or not at all.
 */
function readEntryField(entry: unknown, field: string): unknown {
  if (entry === null || typeof entry !== 'object') return undefined;
  const record = entry as Record<string, unknown>;
  if (record[field] !== undefined) return record[field];
  const payload = record.payload;
  if (payload !== null && typeof payload === 'object') {
    return (payload as Record<string, unknown>)[field];
  }
  return undefined;
}

/** The clicked datum's `field` when it is a string, otherwise null. */
export function clickedEntryString(entry: unknown, field: string): string | null {
  const value = readEntryField(entry, field);
  return typeof value === 'string' ? value : null;
}

/** The clicked datum's `field` when it is a finite number, otherwise null. */
export function clickedEntryNumber(entry: unknown, field: string): number | null {
  const value = readEntryField(entry, field);
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
