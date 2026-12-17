export type CreatorTab = "image" | "voice" | "video";
export function creatorTab(value: unknown): CreatorTab {
  const first = Array.isArray(value) ? value[0] : value;
  return first === "voice" || first === "video" ? first : "image";
}
export const CREATOR_TABS: readonly {id: CreatorTab; label: string}[] = [
  {id: "image", label: "Image"}, {id: "voice", label: "Voice"}, {id: "video", label: "Video"},
];
