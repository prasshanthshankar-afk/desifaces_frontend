import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { needsTranslation, batchMatches, speechTurns, translationReady, approvalPayload } from "../src/features/face/api/conversationReview.ts";
import { savedWorkCategory, savedConversationTarget, itemMatchesSavedWorkCategory, libraryIdentity } from "../src/features/media/libraryTaxonomy.ts";
import { creatorTab } from "../src/core/studio/creatorNavigation.ts";

const fingerprint="a".repeat(64);
const run={thread_id:"thread-a",interrupt:{source_locale:"en-US",target_locale:"hi-IN",source_fingerprint:fingerprint,plan:{scenes:[{sequence:0,dialogue:[{sequence:0,speaker_ref:"Maya",text:"Hello"},{sequence:1,kind:"direction",text:"Smiles"},{sequence:2,speaker_ref:"Ravi",text:"Good morning"}]}]}}};
const batch={batch_key:"b".repeat(64),thread_id:run.thread_id,source_fingerprint:fingerprint,source_locale:"en-US",target_locale:"hi-IN",approved:false,state:"ready",turns:speechTurns(run.interrupt.plan).map(t=>({...t,source_text:t.text,text:"अनुवाद",state:"validated",quality_code:"",revision:1}))};
const genders={Maya:"female",Ravi:"male"};
test("cross-language only; English regional locales retain full locale",()=>{assert.equal(needsTranslation("en-US","en-GB"),false);assert.equal(needsTranslation("en-US","hi-IN"),true);assert.equal(needsTranslation("en-US","ta-IN"),true);});
test("exact turn checkpoint preserves speech and ignores direction",()=>{assert.equal(batch.turns.length,2);assert.equal(batchMatches(run,batch),true);assert.equal(batchMatches(run,{...batch,thread_id:"another"}),false);assert.equal(batchMatches(run,{...batch,source_fingerprint:"c".repeat(64)}),false);assert.equal(batchMatches(run,{...batch,turns:[...batch.turns].reverse()}),false);});
test("approval only after validated translation and all edits/genders saved",()=>{assert.equal(translationReady(batch),true);assert.equal(approvalPayload(run,batch,{},genders).localized_turns.length,2);assert.throws(()=>approvalPayload(run,batch,{"0:0":"unsaved"},genders));assert.throws(()=>approvalPayload(run,batch,{},{}));assert.throws(()=>approvalPayload(run,{...batch,turns:batch.turns.map(t=>({...t,state:"needs_review"}))},{},genders));});
test("classification respects generic historical audio/video with canonical conversation lineage",()=>{assert.equal(savedWorkCategory({asset_class:"video",workflow_kind:"group_photo_conversation"}),"group-videos");assert.equal(savedWorkCategory({studio:"audio",conversation_mode:"ordered_speaker_shots"}),"multi-person-audio");assert.equal(itemMatchesSavedWorkCategory({asset_class:"group_photo"},"group-conversation"),true);assert.equal(itemMatchesSavedWorkCategory({asset_class:"multi_person_audio"},"normal"),false);});
test("saved workflow target retains exact story and workflow identity; missing lineage fails closed",()=>{assert.deepEqual(savedConversationTarget({asset_class:"group_video",story_id:"s1",workflow_id:"w1"}),{storyId:"s1",workflowId:"w1",experience:"shared_scene",resumeOnly:"1"});assert.equal(savedConversationTarget({asset_class:"group_video"}),null);assert.equal(libraryIdentity({media_asset_id:"asset1"}),"asset1");});
test("creator tab selector defaults safely",()=>{assert.equal(creatorTab("voice"),"voice");assert.equal(creatorTab(["video"]),"video");assert.equal(creatorTab("unexpected"),"image");});
test("all build profiles isolate backend origins",()=>{const config=JSON.parse(readFileSync(new URL("../eas.json",import.meta.url)));for(const name of ["development","preview","development-testflight","production"]){const env=config.build[name].env;const production=name==="production";assert.equal(env.EXPO_PUBLIC_DF_ENV,production?"production":"development");for(const [key,value] of Object.entries(env)){if(key.endsWith("_BASE_URL")&&!key.includes("BILLING_RETURN"))assert.equal(new URL(value).host,production?"api.desifaces.ai":"dev-api.desifaces.ai");}}});

import { MAX_MEDIA_REVISIONS, canReviseMedia, mediaRevisionCount, openMediaRevisions, pendingActiveMediaReview, revisionTargets } from "../src/core/studio/mediaRevisionPolicy.ts";
function reviewStage(id, revisions=0, state="awaiting_review", active=true, type="audio") {
  return { stage_run_id:id, stage_type:type, state,
    outputs:[{media_id:id+"-current", is_active:active}],
    reviews:[...Array.from({length:revisions},(_,i)=>({review_item_id:id+"-prior-"+i,media_id:id+"-prior-media-"+i,decision:"revise"})),{review_item_id:id+"-review",media_id:id+"-current",decision:"pending"}] };
}
test("revision policy requires active pending media, excludes approved and capped outputs, counts persisted distinct media",()=>{
  const stage=reviewStage("a",1);
  stage.reviews.push({...stage.reviews[0],review_item_id:"duplicate"});
  assert.equal(MAX_MEDIA_REVISIONS,2);
  assert.equal(mediaRevisionCount(stage),1);
  assert.equal(canReviseMedia(stage),true);
  assert.equal(canReviseMedia(reviewStage("b",2)),false);
  assert.equal(canReviseMedia(reviewStage("c",0,"approved")),false);
  assert.equal(pendingActiveMediaReview(reviewStage("d",0,"awaiting_review",false)),null);
  assert.deepEqual(revisionTargets([stage,reviewStage("b",2),reviewStage("c",0,"approved"),reviewStage("d",0,"awaiting_review",true,"fusion")]).map(item=>item.stageId),["a","d"]);
});
test("bulk revise refreshes authoritative workflow before each review, only opens eligible outputs; no generation",async()=>{
  const stages=[reviewStage("a"),reviewStage("b",1,"awaiting_review",true,"fusion"),reviewStage("c",2)];
  let canonical={workflow_id:"wf",stages};
  const calls=[], opened=[];
  const count=await openMediaRevisions({
    workflowId:"wf",targets:revisionTargets(stages),load:async()=>canonical,
    revise:async id=>{calls.push(id);canonical={...canonical,stages:canonical.stages.map(stage=>stage.reviews.some(r=>r.review_item_id===id)?{...stage,state:"rejected"}:stage)};return canonical;},
    onWorkflow:()=>{},onRevised:id=>opened.push(id),isActive:()=>true,
  });
  assert.equal(count,2);assert.deepEqual(calls,["a-review","b-review"]);assert.deepEqual(opened,["a","b"]);
});
test("stale or replaced candidates fail closed before any revision mutation",async()=>{
  const stage=reviewStage("a");
  const targets=revisionTargets([stage]);let writes=0;
  const canonical={workflow_id:"wf",stages:[{...stage,reviews:[{...stage.reviews[0],review_item_id:"changed"}]}]};
  await assert.rejects(()=>openMediaRevisions({workflowId:"wf",targets,load:async()=>canonical,revise:async()=>{writes++;return canonical;},onWorkflow:()=>{},onRevised:()=>{},isActive:()=>true}),/changed/);
  assert.equal(writes,0);
});
