import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { createOfflineQueue } from "@/lib/galmee/offline-queue";
import { createSyncEngine } from "@/lib/galmee/offline-sync";
import { payRpcArgs, queuedAmount, QUEUEABLE_RPCS } from "./offline-pay";

const LEASE = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const REF = "1b4e28ba-2fa1-41d2-883f-0016d3cca427";

describe("payRpcArgs", () => {
  it("maps the payment form to rn_record_payment arguments with the client_ref", () => {
    expect(payRpcArgs({ lease: LEASE, amount: "1500", method: "telebirr", reference: " TX12 ", clientRef: REF })).toEqual({
      p_lease: LEASE,
      p_amount: 1500,
      p_method: "telebirr",
      p_reference: "TX12",
      p_client_ref: REF,
    });
  });

  it("drops an empty reference and refuses a bad form", () => {
    expect(payRpcArgs({ lease: LEASE, amount: "10", method: "cash", reference: "", clientRef: REF })?.p_reference).toBeUndefined();
    expect(payRpcArgs({ lease: LEASE, amount: "0", method: "cash", clientRef: REF })).toBeNull();
    expect(payRpcArgs({ lease: LEASE, amount: "10", method: "gold", clientRef: REF })).toBeNull();
    expect(payRpcArgs({ lease: "x", amount: "10", method: "cash", clientRef: REF })).toBeNull();
  });

  it("reads a queued payment's amount", () => {
    expect(queuedAmount({ p_amount: 1500 })).toBe(1500);
    expect(queuedAmount({})).toBe(0);
  });
});

describe("offline payment", () => {
  it("waits on the phone when the network is gone and is sent once when it is back", async () => {
    const queue = createOfflineQueue({ dbName: `rn-test-${Math.random()}`, rpcs: QUEUEABLE_RPCS });
    let online = false;
    const seen: string[] = [];
    const engine = createSyncEngine({
      queue,
      isOnline: () => online,
      call: async (_rpc, args) => {
        seen.push(String(args.p_client_ref));
        return { data: "payment-1", error: null, status: 200 };
      },
    });
    const args = payRpcArgs({ lease: LEASE, amount: "500", method: "cash", clientRef: REF })!;
    expect((await engine.callOrQueue("rn_record_payment", args)).status).toBe("queued");
    online = true;
    await engine.replayNow();
    await engine.replayNow();
    expect(seen).toEqual([REF]);
    expect((await queue.counts()).pending).toBe(0);
  });
});
