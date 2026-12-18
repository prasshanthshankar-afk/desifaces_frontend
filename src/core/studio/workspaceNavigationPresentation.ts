/** Visual tab ownership only. Hidden routes retain their existing navigation targets. */
export type WorkspaceTab = "dashboard" | "creator" | "conversation" | "media" | "more";

export function workspaceTabForPath(pathname: string): WorkspaceTab | null {
  const path = pathname.replace(/^\/\(tabs\)/, "");
  if (/^\/face\/(story(?:\/|$)|multi-person(?:\/|$))/.test(path) || /^\/conversation(?:\/|$)/.test(path)) return "conversation";
  if (/^\/(creator|face|audio|fusion)(?:\/|$)/.test(path)) return "creator";
  if (/^\/media(?:\/|$)/.test(path)) return "media";
  if (/^\/dashboard(?:\/|$)/.test(path)) return "dashboard";
  if (/^\/(more|settings|billing)(?:\/|$)/.test(path)) return "more";
  return null;
}
