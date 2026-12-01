/**
 * Date inputs: ISO dates from the caller, Unix seconds for the API.
 */

import { z } from 'zod';
import { ThreadsClientError } from './errors.js';

const isoDate = z.union([z.iso.date(), z.iso.datetime({ offset: true })]);

/** A refined string, because the ISO types put very long patterns in the tool's input schema */
export const dateSchema = z
  .string()
  .refine(
    value => isoDate.safeParse(value).success,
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
  return value === undefined ? undefined : Math.floor(Date.parse(value) / 1000);
}

export function toIso(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toISOString().replace('.000Z', 'Z');
}

/**
 * Converts and checks a date range. Checked here because the API's own answers
 * can mislead: account insights report a reversed range as a temporary problem,
 * and fill days in the future with zeros. A future `until` is therefore moved to now.
 */
export function parseTimeRange(
  input: { since?: string; until?: string },
  earliest?: number,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): TimeRange {
  const since = toUnix(input.since);
  let until = toUnix(input.until);

  if (since !== undefined && since > nowSeconds) {
    throw new ThreadsClientError(`since must not be in the future (now: ${toIso(nowSeconds)}). A plain date starts at midnight UTC.`);
  }
  if (until !== undefined) until = Math.min(until, nowSeconds);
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
