import { z } from "zod";

/**
 * Zod schemas for the Withings Public Health Data API.
 *
 * Withings wraps every response in `{ status, body }` where a non-zero `status`
 * signals an error (the HTTP layer still returns 200). Token endpoints and data
 * endpoints share that envelope, so callers must check `status` before trusting
 * `body`. Measures are integers scaled by a power of ten: `value * 10^unit`.
 */

/** OAuth token payload, unwrapped from the `body` of the requesttoken call. */
export const withingsTokenBody = z.object({
  userid: z.union([z.string(), z.number()]).transform((v) => String(v)),
  access_token: z.string(),
  refresh_token: z.string().nullish(),
  scope: z.string().nullish(),
  expires_in: z.number().nullish(),
  token_type: z.string().nullish(),
});

export const withingsTokenResponse = z.object({
  status: z.number(),
  body: withingsTokenBody.nullish(),
  error: z.string().nullish(),
});

export type WithingsTokenResponse = z.infer<typeof withingsTokenResponse>;

/** A single measure within a group: `value * 10^unit` gives the S.I. value. */
export const withingsMeasure = z.object({
  value: z.number(),
  type: z.number(),
  unit: z.number(),
});

export type WithingsMeasure = z.infer<typeof withingsMeasure>;

/**
 * A measure group: readings captured together (e.g. one weigh-in yields weight,
 * fat ratio, muscle mass...). `date` is the UNIX timestamp of the measurement.
 */
export const withingsMeasureGroup = z.object({
  grpid: z.union([z.string(), z.number()]).transform((v) => String(v)),
  attrib: z.number().nullish(),
  date: z.number(),
  created: z.number().nullish(),
  modified: z.number().nullish(),
  category: z.number().nullish(),
  deviceid: z.string().nullish(),
  measures: z.array(withingsMeasure),
});

export type WithingsMeasureGroup = z.infer<typeof withingsMeasureGroup>;

export const withingsGetmeasBody = z.object({
  updatetime: z.union([z.string(), z.number()]).nullish(),
  timezone: z.string().nullish(),
  measuregrps: z.array(withingsMeasureGroup).default([]),
  more: z.number().nullish(),
  offset: z.number().nullish(),
});

export const withingsGetmeasResponse = z.object({
  status: z.number(),
  body: withingsGetmeasBody.nullish(),
  error: z.string().nullish(),
});

export type WithingsGetmeasBody = z.infer<typeof withingsGetmeasBody>;

/**
 * Withings measure type codes we normalize. Kept as named constants so the
 * adapter's request list and the normalizer stay in sync.
 */
export const MEAS_TYPE = {
  weight: 1,
  height: 4,
  fatFreeMass: 5,
  fatRatio: 6,
  fatMass: 8,
  heartPulse: 11,
  muscleMass: 76,
  hydration: 77,
  boneMass: 88,
  visceralFat: 170,
  bmr: 226,
  metabolicAge: 227,
} as const;
