/**
 * Reads insights responses. Metrics are matched by `name`: the `id` uses other names for some.
 */

export interface RawMetric {
  name?: unknown;
  values?: unknown;
  total_value?: unknown;
  link_total_values?: unknown;
}

function asObjects(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
    : [];
}

export function findMetric(data: unknown, name: string): RawMetric | undefined {
  return asObjects(data).find(metric => metric.name === name);
}

/** A single number: `total_value`, or the only entry in `values` */
export function singleValue(metric: RawMetric | undefined): number | undefined {
  const [total] = asObjects([metric?.total_value]);
  const value = total ? total.value : asObjects(metric?.values)[0]?.value;
  return typeof value === 'number' ? value : undefined;
}

/** A time series with one value per day */
export function dailyValues(metric: RawMetric | undefined): { end_time: string; value: number }[] {
  return asObjects(metric?.values).flatMap(({ end_time, value }) =>
    typeof end_time === 'string' && typeof value === 'number' ? [{ end_time, value }] : []
  );
}

/** Totals per link */
export function linkValues(metric: RawMetric | undefined): { url: string; value: number }[] {
  return asObjects(metric?.link_total_values).flatMap(({ link_url, value }) =>
    typeof link_url === 'string' && typeof value === 'number' ? [{ url: link_url, value }] : []
  );
}
