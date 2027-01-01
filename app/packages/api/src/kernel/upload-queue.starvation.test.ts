import { describe, expect, it } from "vitest";
import { createUploadGate, type Admission, type GateOptions } from "./upload-queue";

// Budget 100, one account at most 40, a long wait unless a test shortens it.
const small = (extra: GateOptions = {}) =>
  createUploadGate({ budget: 100, accountShare: 40, waitMs: 5_000, ...extra });

type Admitted = Extract<Admission, { admitted: true }>;
const isAdmitted = (a: Admission): a is Admitted => a.admitted;

describe("NFR-12 a waiter the budget holds back does not starve the requests behind it", () => {
  it("NFR-12 a budget-held waiter that leaves by abort admits the requests behind it that fit, at once", async () => {
    const gate = small();
    const holder = await gate.admit("holder", 60);
    const controller = new AbortController();
    const blocked = gate.admit("a", 60, controller.signal);
    const behind = gate.admit("b", 5);
    expect(gate.waiting()).toBe(2);
    controller.abort();
    expect(gate.waiting()).toBe(0);
    expect(gate.held()).toBe(65);
    expect((await blocked).admitted).toBe(false);
    const admitted = await behind;
    expect(admitted.admitted).toBe(true);
    if (isAdmitted(admitted)) admitted.release();
    if (isAdmitted(holder)) holder.release();
    expect(gate.held()).toBe(0);
  });

  it("NFR-12 a budget-held waiter that times out admits the requests behind it that fit", async () => {
    const gate = small({ waitMs: 30 });
    const holder = await gate.admit("holder", 60);
    const blocked = gate.admit("a", 60);
    const behind = gate.admit("b", 5);
    expect((await blocked).admitted).toBe(false);
    const admitted = await behind;
    expect(admitted.admitted).toBe(true);
    expect(gate.held()).toBe(65);
    if (isAdmitted(admitted)) admitted.release();
    if (isAdmitted(holder)) holder.release();
    expect(gate.held()).toBe(0);
  });
});

describe("NFR-12 a waiter the share of its account holds back blocks only that account", () => {
  it("NFR-12 a request that its account's share holds back waits, while another account is admitted at once", async () => {
    const gate = small();
    const first = await gate.admit("a", 40);
    const ownLater = gate.admit("a", 10);
    expect(gate.waiting()).toBe(1);
    const other = await gate.admit("b", 10);
    expect(other.admitted).toBe(true);
    expect(gate.heldBy("b")).toBe(10);
    expect(gate.waiting()).toBe(1);
    if (isAdmitted(first)) first.release();
    expect((await ownLater).admitted).toBe(true);
  });
});
