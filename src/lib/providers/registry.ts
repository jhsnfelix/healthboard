import type { Source } from "@/lib/normalized/types";
import type { ProviderAdapter } from "./types";
import { whoopAdapter } from "./whoop/adapter";
import { ouraAdapter } from "./oura/adapter";
import { stravaAdapter } from "./strava/adapter";
import { withingsAdapter } from "./withings/adapter";

/**
 * The single place that knows the concrete set of adapters. The sync engine
 * and API routes resolve adapters through here, so adding a source is a
 * one-line change plus its adapter module.
 */
const adapters: Record<Source, ProviderAdapter> = {
  whoop: whoopAdapter,
  oura: ouraAdapter,
  strava: stravaAdapter,
  withings: withingsAdapter,
};

export function getAdapter(source: Source): ProviderAdapter {
  return adapters[source];
}

export function allAdapters(): ProviderAdapter[] {
  return Object.values(adapters);
}

/** Adapters whose OAuth client credentials are actually configured. */
export function configuredAdapters(): ProviderAdapter[] {
  return allAdapters().filter((a) => a.isConfigured());
}
