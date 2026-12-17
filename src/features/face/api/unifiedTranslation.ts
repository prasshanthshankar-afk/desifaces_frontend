import { api } from "../../../core/api/client";
import { AUDIO_BASE } from "../../../core/config/env";
import type { SpeakerGender, TranslationBatch } from "./conversationReview";
const ROOT="/api/audio/dev101/translation-batches";
function path(key:string) {
  if(!/^[0-9a-f]{64}$/.test(key)) throw Error("Invalid translation batch identifier.");
  return `${ROOT}/${encodeURIComponent(key)}`;
}
export const startTranslation=(threadId:string,genders:Record<string,SpeakerGender>)=>
  api.post<{batch_key:string}>(AUDIO_BASE,ROOT,{thread_id:threadId,speaker_genders:genders});
export const readTranslation=(key:string)=>api.get<TranslationBatch>(AUDIO_BASE,path(key));
export const editTranslation=(key:string,turnId:string,text:string)=>
  api.put(AUDIO_BASE,`${path(key)}/turns/${encodeURIComponent(turnId)}/edit`,{text});
export const retryTranslation=(key:string,turnId:string)=>
  api.post(AUDIO_BASE,`${path(key)}/turns/${encodeURIComponent(turnId)}/retry`,{});
