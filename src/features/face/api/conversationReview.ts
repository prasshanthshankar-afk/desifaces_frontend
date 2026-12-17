/** Source-bound translation review contract, aligned with the DEV web client. */
export type SpeechTurn = {turn_id:string; speaker:string; text:string};
export type TranslationTurn = SpeechTurn & {source_text:string; state:string; quality_code:string; revision:number};
export type TranslationBatch = {batch_key:string; thread_id:string; source_fingerprint:string; source_locale:string; target_locale:string; approved:false; state:string; turns:TranslationTurn[]};
export type ReviewCheckpoint = {thread_id:string; interrupt?: {source_fingerprint?:string; source_locale?:string; target_locale?:string; plan?:unknown}|null};
export type SpeakerGender = "female" | "male";
const clean=(v:unknown)=>String(v??"").trim();
const lang=(s:string)=>s.trim().replace(/_/g,"-").split("-")[0].toLowerCase();
export function needsTranslation(source:string,target:string) {
  return Boolean(lang(source)&&lang(target)&&lang(source)!==lang(target));
}
export function speechTurns(plan:unknown): SpeechTurn[] {
  const result: SpeechTurn[]=[];
  for(const scene of (plan as any)?.scenes||[]) for(const turn of scene?.dialogue||[]) {
    if(clean(turn?.kind||"speech")!=="speech") continue;
    result.push({turn_id:`${scene.sequence}:${turn.sequence}`,speaker:clean(turn?.speaker_ref),text:typeof turn?.text==="string"?turn.text:""});
  }
  return result;
}
export function batchMatches(run:ReviewCheckpoint, batch:TranslationBatch|null): boolean {
  const checkpoint=run.interrupt;
  if(!batch || batch.approved!==false || !checkpoint || !/^[0-9a-f]{64}$/.test(clean(checkpoint.source_fingerprint)) ||
    batch.thread_id!==run.thread_id || batch.source_fingerprint!==checkpoint.source_fingerprint ||
    batch.source_locale!==checkpoint.source_locale || batch.target_locale!==checkpoint.target_locale) return false;
  const expected=speechTurns(checkpoint.plan);
  return expected.length>0 && Array.isArray(batch.turns) && expected.length===batch.turns.length &&
    expected.every((turn,i)=>batch.turns[i]?.turn_id===turn.turn_id &&
      batch.turns[i]?.speaker===turn.speaker && batch.turns[i]?.source_text===turn.text);
}
export function translationReady(batch:TranslationBatch|null) {
  return Boolean(batch?.turns.length && batch.turns.every(t=>["validated","edited_pending_approval"].includes(t.state)&&Boolean(t.text?.trim())));
}
export function translationTerminal(batch:TranslationBatch|null) {
  return Boolean(batch?.turns.length && batch.turns.every(t=>["validated","needs_review","edited_pending_approval"].includes(t.state)));
}
export function approvalPayload(run:ReviewCheckpoint, batch:TranslationBatch|null, edits:Record<string,string>, genders:Record<string,SpeakerGender>) {
  const original=speechTurns(run.interrupt?.plan);
  if(!batchMatches(run,batch)||!batch||!translationReady(batch)||batch.turns.some(t=>edits[t.turn_id]!==undefined&&edits[t.turn_id]!==t.text)||
    original.some(t=>!["female","male"].includes(genders[t.speaker]))) throw Error("Review and save every translated dialogue before approving.");
  return {target_locale:batch.target_locale,source_fingerprint:batch.source_fingerprint,
    localized_turns:batch.turns.map(({turn_id,speaker,source_text,text})=>({turn_id,speaker,source_text,text})),
    speaker_genders:Object.fromEntries([...new Set(original.map(turn=>turn.speaker))].map(s=>[s,genders[s]]))};
}
