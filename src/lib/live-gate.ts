export interface LiveGateInput {
  mode: "demo" | "live";
  liveArmed: boolean;
  explicitApproval: boolean;
  watchOnly: boolean;
  killSwitch: boolean;
  requestedByUser?: boolean;
}

export function canQueueLiveProposal(input: Pick<LiveGateInput, "mode" | "liveArmed" | "requestedByUser" | "killSwitch">): boolean {
  if (input.mode !== "live" || input.killSwitch) return false;
  return input.liveArmed || input.requestedByUser === true;
}

export function liveExecutionDecision(input: LiveGateInput): { allowed: boolean; reason: string } {
  if (input.mode !== "live") return { allowed: false, reason: "live_mode_required" };
  if (input.killSwitch) return { allowed: false, reason: "kill_switch" };
  if (!input.liveArmed) return { allowed: false, reason: "live_disarmed" };
  if (!input.explicitApproval) return { allowed: false, reason: "approval_required" };
  if (input.watchOnly) return { allowed: false, reason: "watch_only_cannot_sign" };
  return { allowed: true, reason: "explicit_user_order" };
}
