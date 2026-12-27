import { describe, expect, it } from "vitest";
import { applyAction } from "../src/lib/engine";
import { canQueueLiveProposal, liveExecutionDecision } from "../src/lib/live-gate";

describe("live execution stays locked until the user orders it", () => {
  it("does not queue autonomous live proposals while disarmed", () => {
    expect(canQueueLiveProposal({ mode: "live", liveArmed: false, killSwitch: false, requestedByUser: false })).toBe(false);
    expect(canQueueLiveProposal({ mode: "live", liveArmed: false, killSwitch: false, requestedByUser: true })).toBe(true);
    expect(canQueueLiveProposal({ mode: "live", liveArmed: true, killSwitch: false })).toBe(true);
  });

  it("blocks real execution in LIVE mode while liveArmed is false", () => {
    const disarmed = liveExecutionDecision({
      mode: "live",
      liveArmed: false,
      explicitApproval: true,
      watchOnly: false,
      killSwitch: false,
    });
    expect(disarmed.allowed).toBe(false);
    expect(disarmed.reason).toBe("live_disarmed");
  });

  it("still requires explicit approval after the bots are armed", () => {
    const armedWithoutClick = liveExecutionDecision({
      mode: "live",
      liveArmed: true,
      explicitApproval: false,
      watchOnly: false,
      killSwitch: false,
    });
    expect(armedWithoutClick.allowed).toBe(false);
    expect(armedWithoutClick.reason).toBe("approval_required");

    const approved = liveExecutionDecision({
      mode: "live",
      liveArmed: true,
      explicitApproval: true,
      watchOnly: false,
      killSwitch: false,
    });
    expect(approved.allowed).toBe(true);
  });

  it("keeps a disarmed LIVE desk from executing, even after an explicit approve click", async () => {
    const owner = `live-lock-${Date.now()}`;
    const live = await applyAction(owner, "setMode", { mode: "live", confirm: true });
    expect(live.mode).toBe("live");
    expect(live.liveArmed).toBe(false);

    const requested = await applyAction(owner, "requestLiveSetup", {});
    expect(requested.liveArmed).toBe(false);
    expect(requested.positions).toHaveLength(0);
    const pendingIds = requested.pending.map((ticket) => ticket.id);

    await expect(applyAction(owner, "approve", { id: pendingIds[0] ?? "missing", confirm: true })).rejects.toThrow("live_disarmed");
    const stillLocked = await applyAction(owner, "disarmLive", {});
    expect(stillLocked.liveArmed).toBe(false);
    expect(stillLocked.positions).toHaveLength(0);
    expect(stillLocked.pending.map((ticket) => ticket.id)).toEqual(pendingIds);
    expect(stillLocked.pending.every((ticket) => ticket.status === "pending")).toBe(true);

    await expect(applyAction(owner, "armLive", {})).rejects.toThrow("arm_confirmation_required");
    const armed = await applyAction(owner, "armLive", { confirm: true });
    expect(armed.liveArmed).toBe(true);
    await expect(applyAction(owner, "approve", { id: pendingIds[0] ?? "missing" })).rejects.toThrow("approval_required");
    const afterArmedClickWithoutConfirm = await applyAction(owner, "disarmLive", {});
    expect(afterArmedClickWithoutConfirm.positions).toHaveLength(0);
    expect(afterArmedClickWithoutConfirm.pending.every((ticket) => ticket.status === "pending")).toBe(true);
  }, 30000);
});
