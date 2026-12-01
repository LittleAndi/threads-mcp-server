import { z } from 'zod';
import { dailyValues, findMetric, linkValues, singleValue } from '../insights.js';
import { threadsGet } from '../threads-client.js';
import { dateSchema, parseTimeRange } from '../time-range.js';

const DEFAULT_METRICS = ['views', 'likes', 'replies', 'reposts', 'quotes', 'followers_count'] as const;

export const getAccountInsightsSchema = z.object({
  metrics: z
    .array(z.enum([...DEFAULT_METRICS, 'clicks']))
    .min(1)
    .default([...DEFAULT_METRICS])
    .describe('Metrics to return. Default: all except "clicks" (clicks per link you shared)'),
  since: dateSchema
    .optional()
    .describe('Start: ISO date (midnight UTC) or date-time with offset. At most about 2 years back. Given without until, the range runs to now'),
  until: dateSchema
    .optional()
    .describe('End, same format, not in the future. Given without since, the range is the two days up to it. Omit both for yesterday and today'),
});

export type GetAccountInsightsInput = z.infer<typeof getAccountInsightsSchema>;

export async function getAccountInsightsTool(input: GetAccountInsightsInput) {
  const { since, until } = parseTimeRange(input);
  const names = [...new Set(input.metrics)];
  const { data } = await threadsGet<{ data?: unknown }>(['me', 'threads_insights'], {
    metric: names.join(','),
    since,
    until,
  });

  const metrics: Record<string, unknown> = {};
  const unavailable: string[] = [];
  for (const name of names) {
    const metric = findMetric(data, name);
    let value: unknown;
    if (name === 'clicks') {
      if (Array.isArray(metric?.link_total_values)) value = linkValues(metric);
    } else if (name === 'views' && Array.isArray(metric?.values)) {
      const daily = dailyValues(metric);
      if (daily.length > 0) value = { total: daily.reduce((sum, day) => sum + day.value, 0), daily };
    } else {
      value = singleValue(metric);
    }
    if (value === undefined) unavailable.push(name);
    else metrics[name] = value;
  }

  return {
    range: {
      since: input.since ?? null,
      until: input.until ?? null,
    },
    metrics,
    // Not zero: the API returned no value
    unavailable: unavailable.length > 0 ? unavailable : undefined,
  };
}
