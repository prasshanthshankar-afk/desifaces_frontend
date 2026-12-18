import { router } from "expo-router";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { api } from "../../core/api/client";
import { endpoints } from "../../core/api/endpoints";
import { AUDIO_BASE, FACE_BASE } from "../../core/config/env";
import ConversationCatalogPicker, { type CatalogChoice } from "./ConversationCatalogPicker";
import { approvalPayload, batchMatches, needsTranslation, speechTurns, translationReady, translationTerminal, type SpeakerGender, type TranslationBatch } from "./api/conversationReview";
import { startTranslation, readTranslation, editTranslation, retryTranslation } from "./api/unifiedTranslation";
import { STUDIO, useStudioViewport } from "../../core/studio/DenseStudioUI";
import {
  createDirectorRun,
  directorCritique,
  directorPlan,
  DirectorRunView,
  getDirectorRun,
  resumeDirectorRun,
} from "./api/multiPersonDirector";

function errorMessage(error: any) {
  const detail = error?.body?.detail;
  if (typeof detail === "string") return detail;
  if (typeof detail?.message === "string") return detail.message;
  if (typeof error?.message === "string") return error.message;
  return "Something went wrong";
}

function humanState(value?: string | null) {
  return String(value || "idle")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (match) => match.toUpperCase());
}

const RUNNING_STATES = new Set([
  "queued",
  "running",
  "drafting",
  "retrieving",
  "planning",
  "critiquing",
  "approved",
  "compiling",
]);

export type MultiPersonExperience = "separate_faces" | "shared_scene";

export default function MultiPersonFaceDirectorScreen({
  experience = "separate_faces",
  groupPhotoId,participantCount,
}: {
  experience?: MultiPersonExperience;
  groupPhotoId?:string;participantCount?:number;
}) {
  const sharedSceneMode = experience === "shared_scene";
  const viewport = useStudioViewport();
  const [brief, setBrief] = useState("");
  const [country,setCountry]=useState("");
  const [region,setRegion]=useState("");
  const [source,setSource]=useState("en-US");
  const [target,setTarget]=useState("en-US");
  const [duration,setDuration]=useState("30");
  const [countries,setCountries]=useState<CatalogChoice[]>([]);
  const [regions,setRegions]=useState<CatalogChoice[]>([]);
  const [locales,setLocales]=useState<CatalogChoice[]>([]);
  const [catalogError,setCatalogError]=useState("");
  const [batch,setBatch]=useState<TranslationBatch|null>(null);
  const [batchKey,setBatchKey]=useState("");
  const [genders,setGenders]=useState<Record<string,SpeakerGender>>({});
  const [edits,setEdits]=useState<Record<string,string>>({});
  const [translationError,setTranslationError]=useState("");
  const [translationBusy,setTranslationBusy]=useState(false);
  const loadCatalog=useCallback(async()=>{
    setCatalogError("");
    try{
      const [c,l]=await Promise.all([api.get<any>(FACE_BASE,endpoints.face.config.countries()),api.get<any>(AUDIO_BASE,endpoints.audio.catalog.locales(false,true))]);
      const list=(x:any,keys:string[])=>Array.isArray(x)?x:keys.map(k=>x?.[k]).find(Array.isArray)||[];
      setCountries(list(c,["items","countries","data"]).filter((x:any)=>x.is_active!==false).map((x:any)=>({code:String(x.country_code||x.code||"").toUpperCase(),label:String(x.display_name||x.country_name||x.name||x.country_code||x.code),raw:x})).filter((x:CatalogChoice)=>x.code).sort((a:CatalogChoice,b:CatalogChoice)=>a.label.localeCompare(b.label)));
      setLocales(list(l,["items","locales","data"]).filter((x:any)=>x.is_user_selectable!==false&&x.tts_supported!==false).map((x:any)=>({code:String(x.locale||x.code||""),label:String(x.display_name||x.native_name||x.label||x.locale||x.code),raw:x})).filter((x:CatalogChoice)=>x.code));
    }catch(e){setCatalogError(errorMessage(e));}
  },[]);
  useEffect(()=>{void loadCatalog();},[loadCatalog]);
  useEffect(()=>{
    let live=true;setRegions([]);setRegion("");
    if(country) void api.get<any>(FACE_BASE,endpoints.face.config.subdivisions(country)).then(r=>{
      const rows=Array.isArray(r)?r:r?.items||r?.subdivisions||r?.regions||r?.data||[];
      if(live&&Array.isArray(rows))setRegions(rows.filter((x:any)=>x.is_active!==false).map((x:any)=>({code:String(x.code||x.region_code||x.subdivision_code||""),label:String(x.display_name||x.name||x.code||x.region_code||x.subdivision_code)})).filter((x:CatalogChoice)=>x.code));
    }).catch(()=>{if(live)setRegions([]);});
    return()=>{live=false;};
  },[country]);
  const [run, setRun] = useState<DirectorRunView | null>(null);
  const [feedback, setFeedback] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [polling, setPolling] = useState(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const refreshRun = useCallback(async (current: DirectorRunView) => {
    const next = await getDirectorRun(current.thread_id);
    if (mounted.current) setRun(next);
    return next;
  }, []);

  useEffect(() => {
    if (!run || !RUNNING_STATES.has(run.state)) return;

    let cancelled = false;
    setPolling(true);
    const timer = setInterval(() => {
      void refreshRun(run).catch((error) => {
        if (!cancelled && mounted.current) {
          Alert.alert("Creative Director", errorMessage(error));
        }
      });
    }, 2400);

    return () => {
      cancelled = true;
      clearInterval(timer);
      if (mounted.current) setPolling(false);
    };
  }, [run, refreshRun]);

  const plan = useMemo(() => directorPlan(run), [run]);
  const critique = useMemo(() => directorCritique(run), [run]);
  const readyStoryId = run?.story_id || run?.workspace?.story_id || null;
  const turns=useMemo(()=>speechTurns(plan),[plan]);
  const requiresTranslation=needsTranslation(run?.interrupt?.source_locale||source,run?.interrupt?.target_locale||target);
  const speakers=[...new Set(turns.map(t=>t.speaker))];
  const matching=Boolean(run&&batchMatches(run,batch));
  const dirty=Boolean(batch?.turns.some(t=>edits[t.turn_id]!==undefined&&edits[t.turn_id]!==t.text));
  const gendersConfirmed=speakers.length>0&&speakers.every(s=>Boolean(genders[s]));
  const canApprove=Boolean(turns.length&&(!requiresTranslation||(matching&&translationReady(batch)&&!dirty&&gendersConfirmed)));
  const refreshBatch=useCallback(async(key:string)=>{
    if(!run)return;
    const current=await readTranslation(key);
    if(!batchMatches(run,current))throw Error("Translation no longer matches this Director review. Start a fresh review.");
    if(mounted.current)setBatch(current);
  },[run]);
  useEffect(()=>{
    if(!batchKey||translationTerminal(batch)||translationBusy||run?.state!=="awaiting_review")return;
    let live=true;
    const timer=setTimeout(()=>{if(live)void refreshBatch(batchKey).catch(e=>{if(live)setTranslationError(errorMessage(e));});},2000);
    return()=>{live=false;clearTimeout(timer);};
  },[batchKey,batch,run?.state,translationBusy,refreshBatch]);
  const prepareTranslation=async()=>{
    if(!run||!gendersConfirmed||translationBusy)return;
    setTranslationBusy(true);setTranslationError("");
    try{
      const result=await startTranslation(run.thread_id,genders);
      if(!/^[0-9a-f]{64}$/.test(result.batch_key))throw Error("Invalid translation batch identifier.");
      setBatchKey(result.batch_key);
      await refreshBatch(result.batch_key);
    }catch(e){setTranslationError(errorMessage(e));}finally{setTranslationBusy(false);}
  };
  async function changeTranslation(turnId:string,action:"edit"|"retry"){
    if(!batchKey||!matching||translationBusy)return;
    setTranslationBusy(true);setTranslationError("");
    try{
      if(action==="edit"){
        const text=edits[turnId];
        if(!text?.trim())throw Error("Enter the corrected translation.");
        await editTranslation(batchKey,turnId,text);
        setEdits(previous=>{const next={...previous};delete next[turnId];return next;});
      }else await retryTranslation(batchKey,turnId);
      await refreshBatch(batchKey);
    }catch(e){setTranslationError(errorMessage(e));}finally{setTranslationBusy(false);}
  }

  const submitBrief = useCallback(async () => {
    const text = brief.trim();
    if (!text) {
      Alert.alert(
        "Conversation Studio",
        sharedSceneMode
          ? "Describe the people and conversation you want to create."
          : "Describe the people and scene you want to create."
      );
      return;
    }

    const targetEntry=locales.find(x=>x.code===target);
    if(!countries.some(x=>x.code===country)||!locales.some(x=>x.code===source&&/^en-[A-Za-z0-9]+$/i.test(x.code))||!targetEntry||
      (needsTranslation(source,target)&&targetEntry.raw?.translate_supported===false)){
      Alert.alert("Conversation Studio","Select an audience country and supported source and target locales.");return;
    }
    setSubmitting(true);
    setBatch(null);setBatchKey("");setEdits({});setGenders({});setTranslationError("");
    setRun(null);
    setFeedback("");
    try {
      const next = await createDirectorRun({
        text:groupPhotoId&&sharedSceneMode?text+"\nUse the selected saved group photo. "+(participantCount?"Write dialogue for exactly "+participantCount+" speaking participants. ":"")+"Do not generate a new image; speakers will be mapped to the selected photo.":text,
        locale: source,
        desired_duration_seconds:Number(duration),
        desired_scene_count: 1,
        constraints: { ...(sharedSceneMode
          ? {
              workflow: "shared_scene_conversation",
              conversation_mode: "shared_scene",
              human_review_required: true,
            }
          : {
              workflow: "face_cast_first",
              conversation_mode: "ordered_speaker_shots",
              human_review_required: true,
            }), source_dialogue_locale:source,requested_output_locale:target,audience_country_code:country,audience_region_code:region||countries.find(x=>x.code===country)?.raw?.region_code||null },
      });
      if (mounted.current) setRun(next);
    } catch (error) {
      Alert.alert("Creative Director", errorMessage(error));
    } finally {
      if (mounted.current) setSubmitting(false);
    }
  }, [brief, sharedSceneMode, country, region, countries, locales, source, target, duration,groupPhotoId,participantCount]);

  const review = useCallback(
    async (approved: boolean) => {
      if (!run || (approved && !canApprove) || translationBusy) return;
      setSubmitting(true);
      try {
        const next = await resumeDirectorRun(run.thread_id, {
          approved,
          feedback: feedback.trim() || null,
          ...(approved && requiresTranslation ? approvalPayload(run,batch,edits,genders):{}),
        });
        if (mounted.current) {
          setRun(next);
          setBatch(null);setBatchKey("");setEdits({});setGenders({});setTranslationError("");
          if (approved) setFeedback("");
        }
      } catch (error) {
        Alert.alert("Creative Director", errorMessage(error));
      } finally {
        if (mounted.current) setSubmitting(false);
      }
    },
    [run, feedback, canApprove, translationBusy, requiresTranslation, batch, edits, genders]
  );

  const openFaceCast = useCallback(() => {
    if (!readyStoryId) return;
    router.push({
      pathname: "/(tabs)/face/story/[storyId]",
      params: {
        storyId: readyStoryId,
        experience: sharedSceneMode ? "shared_scene" : "separate_faces",
        ...(groupPhotoId?{groupPhotoId}:{}),
      },
    } as any);
  }, [readyStoryId, sharedSceneMode,groupPhotoId]);

  const reset = useCallback(() => {
    setRun(null);
    setFeedback("");setBatch(null);setBatchKey("");setEdits({});setGenders({});
  }, []);

  return (
    <View style={styles.safe}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            maxWidth: viewport.contentMaxWidth,
            paddingHorizontal: viewport.horizontalPadding,
          },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.eyebrow}>CONVERSATION STUDIO</Text>
        <Text style={styles.title}>
          {sharedSceneMode
            ? "Turn one group photo into a real conversation"
            : "Add people one by one, then build the conversation"}
        </Text>
        <Text style={styles.subtitle}>
          {sharedSceneMode
            ? "Describe the people, topic and desired outcome. Creative Director prepares speaker-attributed dialogue for review before you create or upload the one group photo used by the conversation."
            : "Describe the people and situation. Creative Director proposes the cast and story plan for review before Face Studio generates anyone."}
        </Text>

        {groupPhotoId&&sharedSceneMode?<Text style={styles.helper}>Saved group photo selected. Image generation is skipped after the photo is validated and mapped to the approved speakers.</Text>:null}
        {!run ? (
          <View style={styles.card}>
            <Text style={styles.label}>Creative brief</Text>
            <TextInput
              value={brief}
              onChangeText={setBrief}
              editable={!submitting}
              multiline
              textAlignVertical="top"
              placeholder={
                sharedSceneMode
                  ? "Example: Maya and Arjun are colleagues discussing whether AI can help small businesses while people remain responsible for important decisions. Give both speakers natural alternating dialogue."
                  : "Example: Ananya, 35, and her father Ravi, 65, are in their Chennai ancestral home discussing how to reopen a community arts space. Create two distinct, natural, expressive characters."
              }
              placeholderTextColor={STUDIO.faint}
              style={styles.input}
            />
            {catalogError?<Pressable onPress={()=>void loadCatalog()}><Text style={styles.errorText}>{catalogError} · Tap to retry</Text></Pressable>:null}
            <ConversationCatalogPicker label="Audience country" choices={countries} value={country} onChange={setCountry} disabled={!countries.length||submitting}/>
            {regions.length>0?<ConversationCatalogPicker label="State / province / region (optional)" choices={[{code:"",label:"None"},...regions]} value={region} onChange={setRegion} disabled={submitting}/>:null}
            <ConversationCatalogPicker label="Original dialogue language (English)" choices={locales.filter(x=>/^en-[A-Za-z0-9]+$/i.test(x.code))} value={source} onChange={setSource} disabled={!locales.length||submitting}/>
            <ConversationCatalogPicker label="Target spoken language" choices={locales} value={target} onChange={setTarget} disabled={!locales.length||submitting}/>
            <ConversationCatalogPicker label="Target duration" choices={[30,45,60,90].map(n=>({code:String(n),label:n+" seconds"}))} value={duration} onChange={setDuration} disabled={submitting}/>
            <Pressable
              onPress={submitBrief}
              disabled={submitting || !brief.trim() || !country || !locales.length}
              style={({ pressed }) => [
                styles.primaryButton,
                (submitting || !brief.trim() || !country || !locales.length) && styles.disabled,
                pressed && styles.pressed,
              ]}
            >
              {submitting ? (
                <ActivityIndicator color="#1c1208" />
              ) : (
                <Text style={styles.primaryText}>
                  {sharedSceneMode ? "Plan group-photo conversation" : "Ask Creative Director"}
                </Text>
              )}
            </Pressable>
          </View>
        ) : (
          <>
            <View style={styles.statusCard}>
              <View>
                <Text style={styles.statusLabel}>Director run</Text>
                <Text style={styles.statusValue}>{humanState(run.state)}</Text>
              </View>
              {(polling || RUNNING_STATES.has(run.state)) && (
                <ActivityIndicator color={STUDIO.accent} />
              )}
            </View>

            {run.errors?.length ? (
              <View style={styles.errorCard}>
                <Text style={styles.errorTitle}>Director error</Text>
                {run.errors.map((item, index) => (
                  <Text key={`${index}-${item}`} style={styles.errorText}>
                    {item}
                  </Text>
                ))}
              </View>
            ) : null}

            {plan ? (
              <View style={styles.card}>
                <Text style={styles.planTitle}>{plan.title}</Text>
                {plan.logline ? <Text style={styles.planSummary}>{plan.logline}</Text> : null}
                {plan.summary ? <Text style={styles.planSummary}>{plan.summary}</Text> : null}

                <Text style={styles.sectionTitle}>Proposed cast</Text>
                {plan.participants.map((participant, index) => (
                  <View key={`${participant.display_name}-${index}`} style={styles.participantRow}>
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>{index + 1}</Text>
                    </View>
                    <View style={styles.participantBody}>
                      <Text style={styles.participantName}>{participant.display_name}</Text>
                      {participant.role ? (
                        <Text style={styles.participantRole}>{participant.role}</Text>
                      ) : null}
                      {participant.visual_direction && Object.keys(participant.visual_direction).length ? (
                        <Text style={styles.participantDetail} numberOfLines={4}>
                          {Object.entries(participant.visual_direction)
                            .map(([key, value]) => `${key}: ${String(value)}`)
                            .join(" • ")}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                ))}

                <Text style={styles.sectionTitle}>Scene plan</Text>
                {plan.scenes.map((scene) => (
                  <View key={scene.sequence} style={styles.sceneRow}>
                    <Text style={styles.sceneTitle}>
                      Scene {scene.sequence + 1}{scene.title ? ` • ${scene.title}` : ""}
                    </Text>
                    {scene.purpose ? <Text style={styles.sceneText}>{scene.purpose}</Text> : null}
                    {scene.participant_refs?.length ? (
                      <Text style={styles.sceneText}>Cast: {scene.participant_refs.join(", ")}</Text>
                    ) : null}
                  </View>
                ))}

                {critique ? (
                  <View style={styles.critiqueBox}>
                    <Text style={styles.critiqueTitle}>
                      Continuity critique • {critique.score}/100
                    </Text>
                    <Text style={styles.critiqueText}>
                      {critique.ready
                        ? "Ready for human review."
                        : "Director revised this plan before review."}
                    </Text>
                    {critique.safety_notes?.map((item, index) => (
                      <Text key={`s-${index}`} style={styles.critiqueText}>
                        • {item}
                      </Text>
                    ))}
                  </View>
                ) : null}
              </View>
            ) : null}

            {run.state === "awaiting_review" ? (
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Human review</Text>
                <Text style={styles.helper}>
                  {sharedSceneMode
                    ? "Approve this conversation plan before choosing the group-photo source. No Face, Audio or Video provider cost is incurred until you explicitly check and confirm pricing."
                    : "Approve this Director plan to create the canonical Story and unlock the participant Face workflow. Or request a revision before any Face provider cost is incurred."}
                </Text>
                <Text style={styles.sectionTitle}>Review the original dialogue</Text>
                {turns.map(t=><View key={t.turn_id} style={styles.sceneRow}><Text style={styles.participantName}>{t.speaker}</Text><Text style={styles.sceneText}>{t.text}</Text></View>)}
                {requiresTranslation?<View>
                  <Text style={styles.sectionTitle}>Language review · {source} → {target}</Text>
                  <Text style={styles.helper}>Confirm each speaker’s gender and review every translated line. No dialogue is approved automatically.</Text>
                  {speakers.map(s=><View key={s} style={styles.sceneRow}>
                    <Text style={styles.label}>{s}</Text>
                    <View style={{flexDirection:"row",gap:8}}>{(["female","male"] as const).map(g=><Pressable key={g} accessibilityRole="button" accessibilityState={{selected:genders[s]===g}} disabled={Boolean(batchKey)||translationBusy} style={[styles.secondaryButton,{flex:1},genders[s]===g&&{borderColor:STUDIO.accent,backgroundColor:STUDIO.accentFill}]} onPress={()=>setGenders(previous=>({...previous,[s]:g}))}><Text style={styles.secondaryText}>{g === "female" ? "Female" : "Male"}</Text></Pressable>)}</View>
                  </View>)}
                  {!batchKey?<Pressable style={[styles.primaryButton,(!gendersConfirmed||translationBusy)&&styles.disabled]} disabled={!gendersConfirmed||translationBusy} onPress={()=>void prepareTranslation()}><Text style={styles.primaryText}>Translate conversation</Text></Pressable>:<Pressable style={styles.secondaryButton} disabled={translationBusy} onPress={()=>void refreshBatch(batchKey).catch(e=>setTranslationError(errorMessage(e)))}><Text style={styles.secondaryText}>Check translation status</Text></Pressable>}
                  {translationBusy||Boolean(batchKey&&!translationTerminal(batch))?<ActivityIndicator color={STUDIO.accent}/>:null}
                  {translationError?<Text style={styles.errorText}>{translationError}</Text>:null}
                  {matching&&batch?.turns.map(t=><View key={t.turn_id} style={styles.sceneRow}>
                    <Text style={styles.participantName}>{t.speaker} · {t.state.replace(/_/g," ")}</Text>
                    <Text style={styles.sceneText}>{t.source_text}</Text>
                    {t.quality_code?<Text style={styles.helper}>{t.quality_code.replace(/_/g," ")}</Text>:null}
                    <TextInput multiline value={edits[t.turn_id]??t.text} editable={!translationBusy&&["validated","needs_review","edited_pending_approval"].includes(t.state)} onChangeText={value=>setEdits(prev=>({...prev,[t.turn_id]:value}))} style={styles.feedbackInput}/>
                    {edits[t.turn_id]!==undefined&&edits[t.turn_id]!==t.text?<Pressable disabled={translationBusy||!edits[t.turn_id].trim()} style={styles.primaryButton} onPress={()=>void changeTranslation(t.turn_id,"edit")}><Text style={styles.primaryText}>Save correction</Text></Pressable>:null}
                    {t.state==="needs_review"?<Pressable disabled={translationBusy} style={styles.secondaryButton} onPress={()=>void changeTranslation(t.turn_id,"retry")}><Text style={styles.secondaryText}>Retry this line</Text></Pressable>:null}
                  </View>)}
                </View>:null}
                <TextInput
                  value={feedback}
                  onChangeText={setFeedback}
                  multiline
                  textAlignVertical="top"
                  placeholder="Optional revision feedback"
                  placeholderTextColor={STUDIO.faint}
                  style={styles.feedbackInput}
                />
                <Pressable
                  onPress={() => void review(true)}
                  disabled={submitting || translationBusy || !canApprove}
                  style={({ pressed }) => [
                    styles.primaryButton,
                    (submitting || translationBusy || !canApprove) && styles.disabled,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.primaryText}>Approve & continue</Text>
                </Pressable>
                <Pressable
                  onPress={() => void review(false)}
                  disabled={submitting}
                  style={({ pressed }) => [
                    styles.secondaryButton,
                    submitting && styles.disabled,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.secondaryText}>Revise plan</Text>
                </Pressable>
              </View>
            ) : null}

            {run.state === "ready" && readyStoryId ? (
              <View style={styles.readyCard}>
                <Text style={styles.readyTitle}>
                  {sharedSceneMode ? "Conversation ready for Group Photo Setup" : "Story ready for Face Studio"}
                </Text>
                <Text style={styles.readyText}>
                  {sharedSceneMode
                    ? (run.workspace?.participants?.length || plan?.participants?.length || 0) > 2
                      ? `${run.workspace?.participants?.length || plan?.participants?.length || 0} speakers are now canonical. You can create and save the group photo, but video conversation and lip-sync currently support 2 people only. This limitation is shown again before any group-photo pricing action.`
                      : `${run.workspace?.participants?.length || plan?.participants?.length || 0} speaker(s) are now canonical. Next, confirm the people and prepare one group photo before Audio or Video can start.`
                    : `${run.workspace?.participants?.length || plan?.participants?.length || 0} participant(s) are now canonical. Face generation still requires pricing confirmation and individual HITL approval.`}
                </Text>
                <Pressable
                  onPress={openFaceCast}
                  style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
                >
                  <Text style={styles.primaryText}>
                    {sharedSceneMode ? "Open Group Photo Setup" : "Open Face Cast"}
                  </Text>
                </Pressable>
              </View>
            ) : null}

            {run.state === "failed" ? (
              <Pressable
                onPress={reset}
                style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
              >
                <Text style={styles.secondaryText}>Start a new brief</Text>
              </Pressable>
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: STUDIO.bg },
  content: {
    width: "100%",
    alignSelf: "center",
    paddingTop: 12,
    paddingBottom: 42,
  },
  eyebrow: {
    color: STUDIO.accentText,
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.15,
  },
  title: {
    color: STUDIO.text,
    fontSize: 20,
    lineHeight: 25,
    fontWeight: "900",
    letterSpacing: -0.25,
    marginTop: 5,
  },
  subtitle: {
    color: STUDIO.muted,
    fontSize: 11,
    lineHeight: 16,
    fontWeight: "600",
    marginTop: 5,
    marginBottom: 12,
    maxWidth: 720,
  },
  card: {
    backgroundColor: STUDIO.surface,
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: STUDIO.border,
    marginBottom: 10,
  },
  label: { color: STUDIO.text, fontSize: 14, fontWeight: "700", marginBottom: 8 },
  input: {
    minHeight: 144,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: STUDIO.border,
    color: STUDIO.text,
    padding: 11,
    fontSize: 13,
    lineHeight: 19,
    backgroundColor: STUDIO.surfaceSoft,
  },
  feedbackInput: {
    minHeight: 84,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: STUDIO.border,
    color: STUDIO.text,
    padding: 11,
    marginTop: 10,
    marginBottom: 10,
    backgroundColor: STUDIO.surfaceSoft,
    fontSize: 12,
    lineHeight: 18,
  },
  primaryButton: {
    minHeight: 48,
    borderRadius: 11,
    backgroundColor: STUDIO.accent,
    borderWidth: 1,
    borderColor: STUDIO.accentBorder,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 10,
    paddingHorizontal: 12,
  },
  primaryText: { color: "#101010", fontWeight: "700", fontSize: 14, textAlign: "center" },
  secondaryButton: {
    minHeight: 48,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: STUDIO.border,
    backgroundColor: STUDIO.surfaceSoft,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
    paddingHorizontal: 12,
  },
  secondaryText: { color: STUDIO.text, fontWeight: "700", fontSize: 14, textAlign: "center" },
  disabled: { opacity: 0.42 },
  pressed: { opacity: 0.76, transform: [{ scale: 0.99 }] },
  statusCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: STUDIO.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: STUDIO.border,
    padding: 11,
    marginBottom: 10,
  },
  statusLabel: {
    color: STUDIO.muted,
    fontSize: 9,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  statusValue: { color: STUDIO.text, fontSize: 14, fontWeight: "900", marginTop: 2 },
  planTitle: { color: STUDIO.text, fontSize: 17, lineHeight: 22, fontWeight: "900" },
  planSummary: { color: STUDIO.muted, fontSize: 11, lineHeight: 16, marginTop: 5 },
  sectionTitle: { color: STUDIO.text, fontSize: 17, fontWeight: "700", marginTop: 16, marginBottom: 9 },
  participantRow: {
    flexDirection: "row",
    marginBottom: 9,
    paddingBottom: 9,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.06)",
  },
  badge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: STUDIO.accentFill,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 9,
  },
  badgeText: { color: STUDIO.accentText, fontSize: 10, fontWeight: "900" },
  participantBody: { flex: 1 },
  participantName: { color: STUDIO.text, fontWeight: "900", fontSize: 13 },
  participantRole: { color: STUDIO.accentText, fontSize: 10, fontWeight: "700", marginTop: 2 },
  participantDetail: { color: STUDIO.muted, fontSize: 10, lineHeight: 15, marginTop: 4 },
  sceneRow: {
    backgroundColor: STUDIO.surfaceSoft,
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
  },
  sceneTitle: { color: STUDIO.text, fontSize: 11, fontWeight: "800" },
  sceneText: { color: STUDIO.text, fontSize: 14, lineHeight: 21, marginTop: 5 },
  critiqueBox: {
    borderRadius: 11,
    backgroundColor: STUDIO.accentFill,
    borderWidth: 1,
    borderColor: STUDIO.accentBorder,
    padding: 10,
    marginTop: 11,
  },
  critiqueTitle: { color: STUDIO.accentText, fontSize: 11, fontWeight: "900" },
  critiqueText: { color: STUDIO.muted, fontSize: 10, lineHeight: 15, marginTop: 3 },
  helper: { color: STUDIO.muted, fontSize: 11, lineHeight: 16 },
  readyCard: {
    backgroundColor: "rgba(67,209,123,0.08)",
    borderColor: "rgba(67,209,123,0.30)",
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    marginBottom: 10,
  },
  readyTitle: { color: "#A8F1C4", fontSize: 14, fontWeight: "900" },
  readyText: { color: STUDIO.muted, fontSize: 11, lineHeight: 16, marginTop: 5 },
  errorCard: {
    backgroundColor: "rgba(255,123,134,0.08)",
    borderColor: "rgba(255,123,134,0.28)",
    borderWidth: 1,
    borderRadius: 14,
    padding: 11,
    marginBottom: 10,
  },
  errorTitle: { color: "#FFC0C6", fontSize: 11, fontWeight: "900", marginBottom: 4 },
  errorText: { color: STUDIO.muted, fontSize: 10, lineHeight: 15 },
});