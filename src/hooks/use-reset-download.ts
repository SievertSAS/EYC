"use client";

import { useSyncExternalStore } from "react";
import { getResetDownloadSnapshot, subscribeResetDownload } from "@/lib/db/reset-download";

/** true mientras corre la descarga inicial posterior a un reset local. */
export function useResetDownloading(): boolean {
  return useSyncExternalStore(subscribeResetDownload, getResetDownloadSnapshot, () => false);
}
