"use client";

import { useSyncExternalStore } from "react";
import { localToday } from "./format";

const noop = () => () => {};

/** Today's date on the visitor's device; null while prerendering. */
export function useToday() {
  return useSyncExternalStore(noop, () => localToday(), () => null);
}
