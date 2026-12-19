// PR 1 de #275 — tras "Resetear" se descarga del servidor de inmediato.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fullSync = vi.fn();
vi.mock("@/lib/supabase/sync-engine", () => ({ fullSync: () => fullSync() }));

import {
  markResetDownloadPending,
  hasResetDownloadPending,
  runPendingResetDownload,
  getResetDownloadSnapshot,
  subscribeResetDownload,
} from "./reset-download";

beforeEach(() => {
  window.localStorage.clear();
  fullSync.mockReset();
  fullSync.mockResolvedValue({ errors: [] });
});
afterEach(() => vi.restoreAllMocks());

describe("reset-download", () => {
  it("sin bandera no descarga nada", async () => {
    expect(await runPendingResetDownload()).toBe(false);
    expect(fullSync).not.toHaveBeenCalled();
  });

  it("con bandera corre fullSync una vez, la consume y avisa el estado", async () => {
    markResetDownloadPending();
    expect(hasResetDownloadPending()).toBe(true);
    const states: boolean[] = [];
    const unsub = subscribeResetDownload(() => states.push(getResetDownloadSnapshot()));

    expect(await runPendingResetDownload()).toBe(true);
    unsub();

    expect(fullSync).toHaveBeenCalledTimes(1);
    expect(hasResetDownloadPending()).toBe(false);
    expect(states).toEqual([true, false]);
    expect(getResetDownloadSnapshot()).toBe(false);
  });

  it("si fullSync falla, loguea, limpia la bandera y no lanza", async () => {
    markResetDownloadPending();
    fullSync.mockRejectedValue(new Error("sin red"));
    await expect(runPendingResetDownload()).resolves.toBe(true);
    expect(hasResetDownloadPending()).toBe(false);
    expect(getResetDownloadSnapshot()).toBe(false);
  });

  it("localStorage inaccesible no rompe (sin bandera)", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("bloqueado");
    });
    expect(hasResetDownloadPending()).toBe(false);
  });
});
