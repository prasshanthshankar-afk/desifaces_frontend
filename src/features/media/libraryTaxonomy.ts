export type SavedWorkCategory =
  | "all"
  | "normal"
  | "group-conversation"
  | "multi-conversation"
  | "face"
  | "audio"
  | "video"
  | "group-photos"
  | "group-audio"
  | "group-videos"
  | "multi-person-faces"
  | "multi-person-audio"
  | "multi-person-videos"
  | "group-photo-conversation"
  | "multi-person-conversation";

function clean(value: unknown) {
  return String(value ?? "").trim();
}

function lower(value: unknown) {
  return clean(value).toLowerCase();
}

function reuse(item: any) {
  return item?.reuse_payload && typeof item.reuse_payload === "object"
    ? item.reuse_payload
    : {};
}

export function conversationKind(item:any):"group_photo_conversation"|"multi_person_conversation"|"" {
  const r=reuse(item);
  const kind=lower(item?.workflow_kind||item?.conversation_kind||r.workflow_kind||r.conversation_kind);
  if(kind==="group_photo_conversation"||kind==="multi_person_conversation")return kind;
  const mode=lower(item?.conversation_mode||r.conversation_mode);
  if(mode==="shared_scene")return "group_photo_conversation";
  if(mode==="ordered_speaker_shots")return "multi_person_conversation";
  const cls=lower(item?.asset_class||r.asset_class||item?.asset_type);
  if(["group_photo","group_audio","group_video"].includes(cls))return "group_photo_conversation";
  if(["multi_person_face","multi_person_audio","multi_person_video"].includes(cls))return "multi_person_conversation";
  return "";
}
export function savedConversationTarget(item:any){
 const r=reuse(item), kind=conversationKind(item), storyId=clean(item?.story_id||r.story_id), workflowId=clean(item?.workflow_id||r.workflow_id);
 if(!kind||!storyId)return null;
 return {storyId,workflowId,experience:kind==="group_photo_conversation"?"shared_scene":"separate_faces",resumeOnly:"1"};
}
export function libraryIdentity(item:any){
  return clean(item?.library_id||item?.media_asset_id||item?.artifact_id||item?.reuse_payload?.media_asset_id);
}

export function savedWorkCategory(item: any): SavedWorkCategory {
  const r = reuse(item);
  const assetClass = lower(item?.asset_class || r?.asset_class);
  const workflowKind = conversationKind(item);
  const studio = lower(item?.studio || item?.asset_type || item?.type || item?.kind);
  const assetRole = lower(item?.asset_role || r?.asset_role);
  if (assetClass === "audio" || assetClass === "video") {
    if(workflowKind === "group_photo_conversation") return assetClass==="audio"?"group-audio":"group-videos";
    if(workflowKind === "multi_person_conversation") return assetClass==="audio"?"multi-person-audio":"multi-person-videos";
  }
  if (assetClass === "group_photo") return "group-photos";
  if (assetClass === "group_audio") return "group-audio";
  if (assetClass === "group_video") return "group-videos";
  if (assetClass === "multi_person_face") return "multi-person-faces";
  if (assetClass === "multi_person_audio") return "multi-person-audio";
  if (assetClass === "multi_person_video") return "multi-person-videos";

  const workflowLevel =
    ["story", "workflow", "conversation"].includes(studio) ||
    ["story", "workflow", "conversation", "final_story"].includes(assetRole);

  if (workflowLevel && workflowKind === "group_photo_conversation") {
    return "group-photo-conversation";
  }
  if (workflowLevel && workflowKind === "multi_person_conversation") {
    return "multi-person-conversation";
  }

  if (studio.includes("audio") || studio.includes("voice")) return workflowKind==="group_photo_conversation"?"group-audio":workflowKind==="multi_person_conversation"?"multi-person-audio":"audio";
  if (studio.includes("video") || studio.includes("fusion")) return workflowKind==="group_photo_conversation"?"group-videos":workflowKind==="multi_person_conversation"?"multi-person-videos":"video";
  if(lower(r.intended_reuse)==="group_photo_conversation"||assetRole==="group_image")return "group-photos";
  return workflowKind==="group_photo_conversation"?"group-photos":workflowKind==="multi_person_conversation"?"multi-person-faces":"face";
}

export function baseLibraryType(category: SavedWorkCategory) {
  if (category === "face") return "face";
  if (category === "audio") return "audio";
  if (category === "video") return "video";
  return "all";
}

export function itemMatchesSavedWorkCategory(
  item: any,
  category: SavedWorkCategory
) {
  if (category === "all") return true;
  if (category === "normal") return ["face","audio","video"].includes(savedWorkCategory(item));
  if (category === "group-conversation") return ["group-photos","group-audio","group-videos","group-photo-conversation"].includes(savedWorkCategory(item));
  if (category === "multi-conversation") return ["multi-person-faces","multi-person-audio","multi-person-videos","multi-person-conversation"].includes(savedWorkCategory(item));
  return savedWorkCategory(item) === category;
}

export function canReuseAsStandaloneFace(item: any) {
  return savedWorkCategory(item) === "face";
}

export const SAVED_WORK_FILTERS: {
  key: SavedWorkCategory;
  label: string;
}[] = [
  { key: "all", label: "All" },
  { key: "normal", label: "Normal" },
  { key: "group-conversation", label: "Group Photo Conversation" },
  { key: "multi-conversation", label: "Multi-Person Conversation" },
  { key: "face", label: "Faces" },
  { key: "audio", label: "Audio" },
  { key: "video", label: "Videos" },
  { key: "group-photos", label: "Group Photos" },
  { key: "group-audio", label: "Group Audio" },
  { key: "group-videos", label: "Group Videos" },
  { key: "multi-person-faces", label: "Multi-Person Faces" },
  { key: "multi-person-audio", label: "Multi-Person Audio" },
  { key: "multi-person-videos", label: "Multi-Person Videos" },
  { key: "group-photo-conversation", label: "Group workflows" },
  { key: "multi-person-conversation", label: "Multi-person workflows" },
];
