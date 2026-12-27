import { requireIdentity } from "../../cursor/identity.js";

export interface Viewer {
  sub: string;
  name: string;
  stage: string;
}

export async function requireViewer(request: Request): Promise<Viewer | Response> {
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  const stage = identity.stage === "preview" ? "preview" : "production";
  return {
    sub: `${stage}:${identity.sub}`,
    name: identity.name || "Desk",
    stage,
  };
}
