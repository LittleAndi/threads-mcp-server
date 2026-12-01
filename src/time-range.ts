/**
 * Date inputs: ISO dates from the caller, Unix seconds for the API.
 */

import { z } from 'zod';
import { ThreadsClientError } from './errors.js';

/** Threads' own timestamps have offsets like +0000 */
function normalize(value: string): string {
  return value.replace(/([+-]\d{2})(\d{2})$/, (match, hours: string, minutes: string) =>
    value.includes('T') ? `${hours}:${minutes}` : match
  );
}

const isoDate = z.union([z.iso.date(), z.iso.datetime({ offset: true })]);

/** A refined string, because the ISO types put very long patterns in the tool's input schema */
export const dateSchema = z
  .string()
  .refine(
    value => isoDate.safeParse(normalize(value)).success,
    'Must be an ISO date (2026-01-31) or a date-time with offset (2026-01-31T12:00:00Z)'
  );

/** The API rejects post dates before this (Unix seconds) */
export const EARLIEST_POST_TIME = 1688540400;

export interface TimeRange {
  since?: number;
  until?: number;
}

function toUnix(value: string | undefined): number | undefined {
  // A date without a time is midnight UTC
  return value === undefined ? undefined : Math.floor(Date.parse(normalize(value)) / 1000);
}

export function toIso(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toISOString().replace('.000Z', 'Z');
}

/**
 * Converts and checks a date range. Checked here because the API's own answers
 * can mislead: account insights report a reversed range as a temporary problem,
 * and fill days in the future with zeros. A future `until` is therefore left out, which means now.
 */
export function parseTimeRange(
  input: { since?: string; until?: string },
  earliest?: number,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): TimeRange {
  const since = toUnix(input.since);
  // Left out rather than set to now, so that a cursor is used with the same request it came from
  const untilInput = toUnix(input.until);
  const until = untilInput !== undefined && untilInput > nowSeconds ? undefined : untilInput;

  if (since !== undefined && since > nowSeconds) {
    throw new ThreadsClientError(`since must not be in the future (now: ${toIso(nowSeconds)}). A plain date starts at midnight UTC.`);
  }
  for (const [name, value] of [['since', since], ['until', until]] as const) {
    if (value !== undefined && earliest !== undefined && value < earliest) {
      throw new ThreadsClientError(`${name} must not be before ${toIso(earliest)}.`);
    }
  }
  if (since !== undefined && until !== undefined && since >= until) {
    throw new ThreadsClientError('since must be before until.');
  }
  return { since, until };
}
