import { z } from 'zod';
import { readSearchUsage, SEARCH_QUOTA } from '../search-quota.js';

export const getSearchQuotaSchema = z.object({});

export type GetSearchQuotaInput = z.infer<typeof getSearchQuotaSchema>;

export async function getSearchQuotaTool(_input: GetSearchQuotaInput) {
  const { used, oldest, warning } = await readSearchUsage();

  return {
    quota_used_24h: used,
    quota_limit_24h: SEARCH_QUOTA,
    oldest_counted: oldest === undefined ? null : new Date(oldest).toISOString(),
    ...(warning ? { warning } : {}),
    note: 'Counted locally by this server. Searches made by other apps also use the quota but are not included.',
  };
}
