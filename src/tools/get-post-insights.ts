import { z } from 'zod';
import { findMetric, singleValue } from '../insights.js';
import { postIdSchema } from '../posts.js';
import { threadsGet } from '../threads-client.js';

const METRICS = ['views', 'likes', 'replies', 'reposts', 'quotes', 'shares'] as const;

export const getPostInsightsSchema = z.object({
  post_id: postIdSchema,
});

export type GetPostInsightsInput = z.infer<typeof getPostInsightsSchema>;

export async function getPostInsightsTool(input: GetPostInsightsInput) {
  const { data } = await threadsGet<{ data?: unknown }>([input.post_id, 'insights'], { metric: METRICS.join(',') });

  const metrics: Partial<Record<(typeof METRICS)[number], number>> = {};
  const unavailable: string[] = [];
  for (const name of METRICS) {
    const value = singleValue(findMetric(data, name));
    if (value === undefined) unavailable.push(name);
    else metrics[name] = value;
  }

  return {
    post_id: input.post_id,
    period: 'lifetime',
    metrics,
    // Not zero: the API returned no value
    unavailable: unavailable.length > 0 ? unavailable : undefined,
  };
}
