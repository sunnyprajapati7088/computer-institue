"use client";

import { useSyncExternalStore } from "react";
import { serverWaking } from "./api";

/** True while any API request has been pending > 4 s (the free-tier API is probably waking up). */
export function useServerWaking(): boolean {
  return useSyncExternalStore(serverWaking.subscribe, serverWaking.get, serverWaking.getServer);
}
