/**
 * Local count of keyword searches. Threads has no endpoint that reports the
 * quota usage, so this only sees searches made by this server.
 *
 * The log has one Unix time in milliseconds per line. Lines are appended, so
 * several server processes can share the file. It is never rewritten, since that
 * could lose a line from another process; a search adds 14 bytes.
 */

import { appendFile, mkdir, readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { loadQuotaFile } from './config.js';
import { ThreadsClientError } from './errors.js';

/** Queries per user in a rolling 24 h, shared by all apps */
export const SEARCH_QUOTA = 2200;

const WINDOW_MS = 24 * 60 * 60 * 1000;
const UNSAVED_WARNING =
  'Some searches could not be saved to the quota log and are forgotten when the server stops. Check THREADS_QUOTA_FILE.';

/** Searches that could not be written to the file. Counted, and retried with the next search. */
let unsaved: number[] = [];
/** Runs reads and writes in this process one at a time */
let queue: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task);
  queue = result.catch(() => undefined);
  return result;
}

async function readLog(path: string): Promise<{ entries: number[]; endsCleanly: boolean }> {
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code === 'ENOENT' || code === 'ENOTDIR') return { entries: [], endsCleanly: true };
    throw new ThreadsClientError('The search quota log could not be read. Check THREADS_QUOTA_FILE and its permissions.');
  }
  const lines = text.split(/\r?\n/).filter(line => line !== '');
  if (!lines.every(line => /^\d+$/.test(line))) {
    // Never written to either: it may not be our file
    throw new ThreadsClientError('The search quota log has unexpected content. Delete it or change THREADS_QUOTA_FILE.');
  }
  // An interrupted write leaves a shorter line, or a longer one if another process then appended to it
  const entries = lines.filter(line => line.length >= 13).map(line => Number(line.slice(-13)));
  return { entries, endsCleanly: text === '' || text.endsWith('\n') };
}

export interface SearchUsage {
  used: number;
  /** Time of the oldest counted search */
  oldest?: number;
  /** Set when searches are only counted in memory */
  warning?: string;
}

function usage(entries: number[], now: number): SearchUsage {
  // Entries up to a day ahead (a changed clock) count: too many is safer than too few
  const recent = [...entries, ...unsaved].filter(entry => entry > now - WINDOW_MS && entry < now + WINDOW_MS);
  return {
    used: recent.length,
    ...(recent.length > 0 ? { oldest: recent.reduce((a, b) => Math.min(a, b)) } : {}),
    ...(unsaved.length > 0 ? { warning: UNSAVED_WARNING } : {}),
  };
}

/** Searches counted in the last 24 h. Throws if the log cannot be read. */
export function readSearchUsage(now: number = Date.now()): Promise<SearchUsage> {
  return enqueue(async () => usage((await readLog(loadQuotaFile())).entries, now));
}

/** Logs a search and returns the usage. Throws if the log cannot be read. */
export function recordSearch(now: number = Date.now()): Promise<SearchUsage> {
  return enqueue(async () => {
    unsaved.push(now);
    const path = loadQuotaFile();
    const { entries, endsCleanly } = await readLog(path);
    const batch = [...unsaved];
    try {
      await mkdir(dirname(path), { recursive: true, mode: 0o700 });
      await appendFile(path, (endsCleanly ? '' : '\n') + batch.map(entry => `${entry}\n`).join(''), { mode: 0o600 });
    } catch {
      return usage(entries, now); // still in `unsaved`
    }
    unsaved = unsaved.slice(batch.length);
    const saved = [...entries, ...batch];
    return usage(saved, now);
  });
}
