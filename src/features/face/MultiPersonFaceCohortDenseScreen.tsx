import { Ionicons } from "@expo/vector-icons";
import { nativeUiRevision } from "../../core/diagnostics/nativeUiRevision";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import {
  CompactButton,
  Divider,
  humanState,
  ProgressLine,
  SectionLabel,
  StatusPill,
  STUDIO,
  StudioHero,
  StoryWorkflowProgress,
  Surface,
  useStudioViewport,
} from "../../core/studio/DenseStudioUI";
import {
  getStudioProductionPreflight,
  setParticipantFaceProfile,
  userFacingStudioError,
  type StudioProductionPreflight,
} from "../../core/studio/productionExperience";
import {
  dispatchParticipantFace,
  displayPrice,
  ensureStoryStudioWorkflow,
  faceCohort,
  faceStages,
  getFaceMediaReadUrl,
  getStoryWorkspace,
  getStudioWorkflow,
  latestFaceOutput,
  latestPendingReview,
  previewParticipantFace,
  pricingQuote,
  reviewStudioOutput,
  syncParticipantFace,
  type FacePricingPreview,
  type FaceSyncResult,
  type StoryWorkspaceView,
  type StudioStageView,
  type StudioWorkflowView,
} from "./api/multiPersonFace";

type Props = {
  storyId: string;
  workflowId?:string;
  onUseSavedFace?: (participantId: string) => void;
  reusedFaceUrls?: Record<string, string>;
};
type StageMap<T> = Record<string, T>;

function clean(value: unknown) {
  return String(value ?? "").trim();
}

function participantMeta(participant: any) {
  const persona = participant?.persona ?? {};
  const gender = clean(persona.gender ?? persona.gender_presentation ?? persona.sex);
  const age = clean(persona.age ?? persona.age_presentation ?? persona.age_range);
  return [gender ? humanState(gender) : "", age ? `${age}${/^\d+$/.test(age) ? " yrs" : ""}` : ""]
    .filter(Boolean)
    .join(" • ");
}

function stageTone(state: string) {
  if (state === "approved") return "success" as const;
  if (state === "awaiting_review") return "accent" as const;
  if (state === "failed" || state === "rejected") return "danger" as const;
  return "neutral" as const;
}

function shortStatus(stage: StudioStageView, needsChoice: boolean) {
  if (needsChoice) return "One quick choice before creating a new Face";
  switch (stage.state) {
    case "approved": return "Identity locked";
    case "awaiting_review": return "Your Face is ready to review";
    case "generating": return "Creating this Face in parallel with the rest of your cast…";
    case "failed": return "Creation did not finish — retry only this character";
    case "rejected": return "Ready for a new version";
    default: return "Ready to check price";
  }
}

function previewCredits(preview: FacePricingPreview | undefined): number | null {
  if (!preview) return null;
  const text = displayPrice(preview);
  const match = clean(text).match(/([0-9]+(?:\.[0-9]+)?)/);
  return match ? Number(match[1]) : null;
}

export default function MultiPersonFaceCohortDenseScreen({
  storyId,
  workflowId,
  onUseSavedFace,
  reusedFaceUrls,
}: Props) {
  const viewport = useStudioViewport();
  const [workspace, setWorkspace] = useState<StoryWorkspaceView | null>(null);
  const [workflow, setWorkflow] = useState<StudioWorkflowView | null>(null);
  const [preflight, setPreflight] = useState<StudioProductionPreflight | null>(null);
  const [previews, setPreviews] = useState<StageMap<FacePricingPreview>>({});
  const [syncs, setSyncs] = useState<StageMap<FaceSyncResult>>({});
  const [mediaUrls, setMediaUrls] = useState<StageMap<string>>({});
  const [busy, setBusy] = useState<StageMap<boolean>>({});
  const [batchBusy, setBatchBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const mounted = useRef(true);

  const castLoaded = Boolean(workflow);
  useEffect(() => {
    if (nativeUiRevision && castLoaded) console.log("DF_NATIVE_CAST_LAYOUT_ACTIVE=" + nativeUiRevision);
  }, [castLoaded]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const hydrateMedia = useCallback(async (nextWorkflow: StudioWorkflowView) => {
    const candidates = faceStages(nextWorkflow)
      .map((stage) => ({ stage, output: latestFaceOutput(stage) }))
      .filter((item) => Boolean(item.output?.media_id));
    if (!candidates.length) return;
    const settled = await Promise.allSettled(
      candidates.map((item) => getFaceMediaReadUrl(String(item.output?.media_id)))
    );
    if (!mounted.current) return;
    const patch: StageMap<string> = {};
    settled.forEach((result, index) => {
      if (result.status === "fulfilled" && result.value.read_url) {
        patch[candidates[index].stage.stage_run_id] = result.value.read_url;
      }
    });
    setMediaUrls((current) => ({ ...current, ...patch }));
  }, []);

  const load = useCallback(async (quiet = false) => {
    if (!storyId) return;
    if (!quiet) setLoading(true);
    setMessage("");
    try {
      const [nextWorkspace, initialWorkflow] = await Promise.all([
        getStoryWorkspace(storyId),
        ensureStoryStudioWorkflow(storyId,undefined,workflowId),
      ]);
      let latestWorkflow = initialWorkflow;
      const recoverable = faceStages(initialWorkflow).filter((stage) =>
        ["generating", "awaiting_review", "approved"].includes(stage.state) ||
        Boolean(stage.metadata?.compatibility_face_job_id)
      );
      if (recoverable.length) {
        const settled = await Promise.allSettled(
          recoverable.map((stage) => syncParticipantFace(initialWorkflow.workflow_id, stage.stage_run_id))
        );
        const recovered: StageMap<FaceSyncResult> = {};
        settled.forEach((result, index) => {
          if (result.status === "fulfilled") {
            recovered[recoverable[index].stage_run_id] = result.value;
            latestWorkflow = result.value.workflow || latestWorkflow;
          }
        });
        if (mounted.current) setSyncs((current) => ({ ...current, ...recovered }));
      }
      const nextPreflight = await getStudioProductionPreflight(latestWorkflow.workflow_id);
      if (!mounted.current) return;
      setWorkspace(nextWorkspace);
      setWorkflow(latestWorkflow);
      setPreflight(nextPreflight);
      await hydrateMedia(latestWorkflow);
    } catch (error) {
      if (mounted.current) setMessage(userFacingStudioError(error));
    } finally {
      if (mounted.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [hydrateMedia, storyId,workflowId]);

  useEffect(() => { void load(); }, [load]);

  const stages = useMemo(() => faceStages(workflow), [workflow]);
  const cohort = useMemo(() => faceCohort(workflow), [workflow]);
  const participantById = useMemo(
    () => new Map((workspace?.participants ?? []).map((p) => [p.participant_id, p])),
    [workspace]
  );
  const preflightByParticipant = useMemo(
    () => new Map((preflight?.face?.items ?? []).map((item) => [item.participant_id, item])),
    [preflight]
  );

  const batchTargets = useMemo(
    () => stages.filter((stage) => {
      const participantId = clean(stage.participant_id);
      return (
        ["pending", "ready", "failed", "rejected"].includes(stage.state) &&
        Boolean(participantId) &&
        Boolean(preflightByParticipant.get(participantId)?.ready_for_pricing)
      );
    }),
    [preflightByParticipant, stages]
  );
  const batchQuoted = useMemo(
    () => batchTargets.length > 0 && batchTargets.every((stage) => Boolean(previews[stage.stage_run_id])),
    [batchTargets, previews]
  );
  const batchCredits = useMemo(() => {
    if (!batchQuoted) return null;
    const values = batchTargets.map((stage) => previewCredits(previews[stage.stage_run_id]));
    return values.every((value) => value !== null)
      ? (values as number[]).reduce((sum, value) => sum + value, 0)
      : null;
  }, [batchQuoted, batchTargets, previews]);
  const generatingCount = stages.filter((stage) => stage.state === "generating").length;
  const reviewReadyCount = stages.filter((stage) => stage.state === "awaiting_review").length;

  const syncStage = useCallback(async (stage: StudioStageView, quiet = false) => {
    if (!workflow) return;
    if (!quiet) setBusy((c) => ({ ...c, [stage.stage_run_id]: true }));
    try {
      const result = await syncParticipantFace(workflow.workflow_id, stage.stage_run_id);
      if (!mounted.current) return;
      setSyncs((c) => ({ ...c, [stage.stage_run_id]: result }));
      setWorkflow(result.workflow);
      if (result.image_url) {
        setMediaUrls((c) => ({ ...c, [stage.stage_run_id]: String(result.image_url) }));
      } else {
        await hydrateMedia(result.workflow);
      }
      setPreflight(await getStudioProductionPreflight(workflow.workflow_id));
    } catch (error) {
      if (!quiet) setMessage(userFacingStudioError(error));
    } finally {
      if (mounted.current && !quiet) setBusy((c) => ({ ...c, [stage.stage_run_id]: false }));
    }
  }, [hydrateMedia, workflow]);

  useEffect(() => {
    if (!workflow) return;
    const generating = faceStages(workflow).filter((stage) => stage.state === "generating");
    if (!generating.length) return;
    const timer = setInterval(() => generating.forEach((stage) => void syncStage(stage, true)), 2600);
    return () => clearInterval(timer);
  }, [syncStage, workflow]);

  const choosePresentation = useCallback(async (
    stage: StudioStageView,
    gender: "female" | "male"
  ) => {
    if (!workflow || !stage.participant_id) return;
    setBusy((c) => ({ ...c, [stage.stage_run_id]: true }));
    setMessage("");
    try {
      const next = await setParticipantFaceProfile(
        workflow.workflow_id,
        String(stage.participant_id),
        gender
      );
      if (!mounted.current) return;
      setPreflight(next);
      setWorkspace(await getStoryWorkspace(storyId));
    } catch (error) {
      setMessage(userFacingStudioError(error));
    } finally {
      if (mounted.current) setBusy((c) => ({ ...c, [stage.stage_run_id]: false }));
    }
  }, [storyId, workflow]);

  const checkPrice = useCallback(async (stage: StudioStageView) => {
    if (!workflow) return;
    const ready = stage.participant_id
      ? preflightByParticipant.get(String(stage.participant_id))?.ready_for_pricing
      : false;
    if (!ready) {
      setMessage("Complete the one highlighted character choice, or use a saved Face, before checking price.");
      return;
    }
    setBusy((c) => ({ ...c, [stage.stage_run_id]: true }));
    setMessage("");
    try {
      const preview = await previewParticipantFace(workflow.workflow_id, stage.stage_run_id);
      if (mounted.current) setPreviews((c) => ({ ...c, [stage.stage_run_id]: preview }));
    } catch (error) {
      setMessage(userFacingStudioError(error));
    } finally {
      if (mounted.current) setBusy((c) => ({ ...c, [stage.stage_run_id]: false }));
    }
  }, [preflightByParticipant, workflow]);

  const checkCastPrice = useCallback(async () => {
    if (!workflow || !batchTargets.length) return;
    setBatchBusy(true);
    setMessage("");
    try {
      const results = await Promise.all(
        batchTargets.map((stage) => previewParticipantFace(workflow.workflow_id, stage.stage_run_id))
      );
      if (!mounted.current) return;
      const patch: StageMap<FacePricingPreview> = {};
      results.forEach((preview) => { patch[preview.stage_run_id] = preview; });
      setPreviews((current) => ({ ...current, ...patch }));
    } catch (error) {
      setMessage(userFacingStudioError(error));
    } finally {
      if (mounted.current) setBatchBusy(false);
    }
  }, [batchTargets, workflow]);

  const generate = useCallback(async (stage: StudioStageView) => {
    if (!workflow) return;
    const preview = previews[stage.stage_run_id];
    if (!preview) return void checkPrice(stage);
    setBusy((c) => ({ ...c, [stage.stage_run_id]: true }));
    setMessage("");
    try {
      await dispatchParticipantFace(workflow.workflow_id, stage.stage_run_id, pricingQuote(preview));
      const next = await getStudioWorkflow(workflow.workflow_id);
      if (!mounted.current) return;
      setWorkflow(next);
      setPreviews((c) => {
        const copy = { ...c };
        delete copy[stage.stage_run_id];
        return copy;
      });
      setPreflight(await getStudioProductionPreflight(workflow.workflow_id));
    } catch (error) {
      setMessage(userFacingStudioError(error));
    } finally {
      if (mounted.current) setBusy((c) => ({ ...c, [stage.stage_run_id]: false }));
    }
  }, [checkPrice, previews, workflow]);

  const generateCast = useCallback(() => {
    if (!workflow || !batchQuoted || !batchTargets.length) return;
    Alert.alert(
      "Create remaining Faces?",
      `${batchTargets.length} Face${batchTargets.length === 1 ? "" : "s"} will be submitted together and created in parallel.${batchCredits !== null ? `\n\nEstimated total: ${batchCredits} credits.` : ""}\n\nYou can continue working while the cast is created.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Create in parallel",
          onPress: () => void (async () => {
            setBatchBusy(true);
            setMessage("");
            const targetBusy: StageMap<boolean> = {};
            batchTargets.forEach((stage) => { targetBusy[stage.stage_run_id] = true; });
            setBusy((current) => ({ ...current, ...targetBusy }));
            try {
              await Promise.all(
                batchTargets.map((stage) => {
                  const preview = previews[stage.stage_run_id];
                  if (!preview) throw new Error("Face price changed before confirmation.");
                  return dispatchParticipantFace(
                    workflow.workflow_id,
                    stage.stage_run_id,
                    pricingQuote(preview)
                  );
                })
              );
              if (!mounted.current) return;
              const next = await getStudioWorkflow(workflow.workflow_id);
              setWorkflow(next);
              setPreviews({});
              setPreflight(await getStudioProductionPreflight(workflow.workflow_id));
              setMessage(`${batchTargets.length} Face jobs were submitted together. They are now being created in parallel.`);
            } catch (error) {
              setMessage(userFacingStudioError(error));
              const authoritative = await getStudioWorkflow(workflow.workflow_id).catch(() => null);
              if (authoritative && mounted.current) setWorkflow(authoritative);
            } finally {
              if (mounted.current) {
                setBatchBusy(false);
                setBusy((current) => {
                  const copy = { ...current };
                  batchTargets.forEach((stage) => { delete copy[stage.stage_run_id]; });
                  return copy;
                });
              }
            }
          })(),
        },
      ]
    );
  }, [batchCredits, batchQuoted, batchTargets, previews, workflow]);

  const review = useCallback(async (
    stage: StudioStageView,
    decision: "approved" | "rejected" | "revise"
  ) => {
    if (!workflow) return;
    setBusy((c) => ({ ...c, [stage.stage_run_id]: true }));
    setMessage("");
    try {
      const authoritative = await getStudioWorkflow(workflow.workflow_id);
      const current = faceStages(authoritative).find((item) => item.stage_run_id === stage.stage_run_id);
      const pending = latestPendingReview(current);
      if (!pending) {
        setWorkflow(authoritative);
        await hydrateMedia(authoritative);
        setMessage("The latest review state has been loaded.");
        return;
      }
      const next = await reviewStudioOutput(pending.review_item_id, decision);
      if (!mounted.current) return;
      setWorkflow(next);
      await hydrateMedia(next);
      setPreflight(await getStudioProductionPreflight(workflow.workflow_id));
      if (decision !== "approved") {
        setPreviews((c) => {
          const copy = { ...c };
          delete copy[stage.stage_run_id];
          return copy;
        });
      }
    } catch (error) {
      setMessage(userFacingStudioError(error));
    } finally {
      if (mounted.current) setBusy((c) => ({ ...c, [stage.stage_run_id]: false }));
    }
  }, [hydrateMedia, workflow]);

  if (loading && !workflow) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={STUDIO.accent} />
          <Text style={styles.loading}>Preparing your cast…</Text>
        </View>
      </SafeAreaView>
    );
  }

  const required = cohort?.required_total ?? stages.length;
  const approved = cohort?.approved_total ?? stages.filter((s) => s.state === "approved").length;

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { maxWidth: viewport.contentMaxWidth, paddingHorizontal: viewport.horizontalPadding },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={STUDIO.accent}
            onRefresh={() => { setRefreshing(true); void load(true); }}
          />
        }
      >
        <StudioHero
          eyebrow="STORY • FACE"
          title={workspace?.title || "Character cast"}

        />
        <StoryWorkflowProgress active="face" canonicalStage={workflow?.current_stage} complete={workflow?.state === "completed"} />

        {message ? (
          <Surface style={styles.messageBox} accent>
            <Text style={styles.messageText}>{message}</Text>
          </Surface>
        ) : null}

        {required > 1 && (batchTargets.length || generatingCount || reviewReadyCount) ? (
          <Surface style={styles.batchCard} accent={batchQuoted || generatingCount > 0}>
            <View style={styles.batchHeader}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.batchTitle}>
                  {generatingCount > 0
                    ? `Creating ${generatingCount} Face${generatingCount === 1 ? "" : "s"} in parallel`
                    : batchQuoted
                      ? `${batchTargets.length} Face${batchTargets.length === 1 ? "" : "s"} ready to create together`
                      : "Create the remaining cast together"}
                </Text>
                <Text style={styles.batchMeta}>
                  {generatingCount > 0
                    ? `${reviewReadyCount} already ready to review. You can continue working while the rest finish.`
                    : batchQuoted
                      ? `${batchCredits !== null ? `${batchCredits} credits total • ` : ""}one confirmed price per Face. All jobs are submitted together.`
                      : `${batchTargets.length} eligible Face${batchTargets.length === 1 ? "" : "s"}. Check all prices at once, then confirm one parallel submission.`}
                </Text>
              </View>
              {generatingCount > 0 ? <ProgressLine current={reviewReadyCount + approved} total={required} label="Ready" /> : null}
            </View>
            {batchTargets.length > 0 && generatingCount === 0 ? (
              <View style={styles.batchActions}>
                {!batchQuoted ? (
                  <CompactButton label="Check remaining cast price" onPress={() => void checkCastPrice()} disabled={batchBusy} fill />
                ) : (
                  <>
                    <CompactButton label="Create Faces in parallel" onPress={generateCast} disabled={batchBusy} tone="primary" fill />
                    <CompactButton label="Refresh cast price" onPress={() => void checkCastPrice()} disabled={batchBusy} fill />
                  </>
                )}
                {batchBusy ? <ActivityIndicator size="small" color={STUDIO.accent} /> : null}
              </View>
            ) : null}
          </Surface>
        ) : null}

        <SectionLabel
          title={required === 1 ? (approved === 1 ? "Presenter ready" : reviewReadyCount ? "Review your presenter" : "Choose your presenter") : "Your cast"}
          meta={`${approved}/${required} approved`}
        />

        {stages.map((stage, index) => {
          const participantId = String(stage.participant_id || "");
          const participant = participantById.get(participantId);
          const item = preflightByParticipant.get(participantId);
          const needsChoice = Boolean(item?.missing_fields?.includes("gender_presentation"));
          const preview = previews[stage.stage_run_id];
          const synced = syncs[stage.stage_run_id];
          const reusedImageUrl = clean(reusedFaceUrls?.[participantId]);
          const imageUrl = synced?.image_url || mediaUrls[stage.stage_run_id] || reusedImageUrl || "";
          const isBusy = Boolean(busy[stage.stage_run_id]);
          const canReview = stage.state === "awaiting_review" && Boolean(latestPendingReview(stage));
          const canPrice = ["pending", "ready", "failed", "rejected"].includes(stage.state) && Boolean(item?.ready_for_pricing);
          const prompt = clean(preview?.studio_input?.user_prompt || synced?.prompt_used);
          const attempt = synced?.attempt_no || stage.metadata?.face_attempt_count;

          const savedFaceAction = stage.state !== "approved" && onUseSavedFace && participantId ? (
                    <Pressable accessibilityRole="button" accessibilityLabel="Use saved Face" onPress={() => onUseSavedFace(participantId)} disabled={isBusy || stage.state === "generating"} style={({pressed}) => [styles.reuseAction, (isBusy || stage.state === "generating") && styles.disabled, pressed && styles.pressed]}>
                      <Ionicons name="images-outline" size={22} color={STUDIO.accentText} />
                      <View style={styles.reuseCopy}>
                        <Text style={styles.reuseTitle}>Use saved Face</Text>
                        <Text style={styles.reuseMeta}>Reuse an existing identity at no added Face-generation charge.</Text>
                      </View>
                      <Ionicons name="chevron-forward" size={18} color={STUDIO.muted} />
                    </Pressable>
                  ) : null;

          return (
            <Surface key={stage.stage_run_id} accent={stage.state === "approved"} style={styles.characterCard}>
              {imageUrl ? (
                <View style={styles.mediaBox}>
                  <Image source={{ uri: imageUrl }} style={styles.image} resizeMode="contain" accessibilityLabel={participant?.display_name || "Face preview"} />
                </View>
              ) : null}
              <View style={styles.identityRow}>
                {!imageUrl ? (
                  <View style={styles.placeholder}>
                    {stage.state === "generating" ? <ActivityIndicator color={STUDIO.accent} /> : <Ionicons name="person-outline" size={28} color={STUDIO.muted} />}
                  </View>
                ) : null}
                <View style={styles.details}>
                  <Text style={styles.name}>{participant?.display_name || `Character ${index + 1}`}</Text>
                  <Text style={styles.meta}>{participantMeta(participant) || "Character identity"}</Text>
                  <StatusPill value={humanState(stage.state)} tone={stageTone(stage.state)} />
                </View>
              </View>
              <Text style={styles.status}>{shortStatus(stage, needsChoice)}</Text>

              <View style={styles.characterContent}>
                  {needsChoice ? (
                    <View style={styles.choiceBox}>
                      <Text style={styles.choiceTitle}>Face presentation</Text>
                      <Text style={styles.choiceMeta}>Choose once, or reuse a saved Face.</Text>
                      <View style={styles.choiceRow}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Female"
                          onPress={() => void choosePresentation(stage, "female")}
                          disabled={isBusy}
                          accessibilityState={{disabled: isBusy}}
                          style={({ pressed }) => [styles.choiceButton, isBusy && styles.disabled, pressed && styles.pressed]}
                        >
                          <Text style={styles.choiceButtonText}>Female</Text>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Male"
                          onPress={() => void choosePresentation(stage, "male")}
                          disabled={isBusy}
                          accessibilityState={{disabled: isBusy}}
                          style={({ pressed }) => [styles.choiceButton, isBusy && styles.disabled, pressed && styles.pressed]}
                        >
                          <Text style={styles.choiceButtonText}>Male</Text>
                        </Pressable>
                      </View>
                    </View>
                  ) : null}

                  {preview ? (
                    <View style={styles.priceLine}>
                      <Text style={styles.priceLabel}>Price</Text>
                      <Text style={styles.priceValue}>{displayPrice(preview)}</Text>
                    </View>
                  ) : null}

                  {prompt ? (
                    <View style={styles.promptLine}>
                      <Text style={styles.promptLabel}>desifaces direction</Text>
                      <Text style={styles.promptText}>{prompt}</Text>
                    </View>
                  ) : null}

                  {attempt ? <Text style={styles.attempt}>Attempt {String(attempt)}</Text> : null}
                </View>

                <View style={styles.actionRail}>
                  {isBusy ? <ActivityIndicator size="small" color={STUDIO.accent} /> : null}

                  {!canReview ? savedFaceAction : null}
                  {needsChoice && !canPrice ? <CompactButton label="Check price" onPress={() => void checkPrice(stage)} disabled fill /> : null}
                  {canPrice && !preview ? (
                    <CompactButton
                      label={stage.state === "failed" ? "Retry price" : stage.state === "rejected" ? "New version" : "Check price"}
                      tone="primary"
                      onPress={() => void checkPrice(stage)}
                      disabled={isBusy || batchBusy}
                      fill
                    />
                  ) : null}

                  {canPrice && preview ? (
                    <>
                      <CompactButton
                        label="Generate"
                        onPress={() => void generate(stage)}
                        disabled={isBusy || batchBusy}
                        tone="primary"
                        fill
                      />
                      <CompactButton label="Reprice" onPress={() => void checkPrice(stage)} disabled={isBusy || batchBusy} fill />
                    </>
                  ) : null}

                  {canReview ? (
                    <>
                      <CompactButton label="Approve Face" onPress={() => void review(stage, "approved")} disabled={isBusy} tone="primary" fill />
                      <CompactButton label="Revise" onPress={() => void review(stage, "revise")} disabled={isBusy} fill />
                      <CompactButton label="Reject" onPress={() => void review(stage, "rejected")} disabled={isBusy} tone="danger" fill />
                    </>
                  ) : null}

                  {canReview ? savedFaceAction : null}
                  {stage.state === "generating" ? <CompactButton label="Refresh" onPress={() => void syncStage(stage)} disabled={isBusy} fill /> : null}
                  {stage.state === "approved" ? <StatusPill value="Locked" tone="success" /> : null}
                </View>
            </Surface>
          );
        })}

        <Divider />
        <View style={styles.footerRow}>
          <Text style={styles.footerTitle}>{approved === required && required > 0 ? "Cast ready for Audio" : "Face cast in progress"}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: STUDIO.bg },
  content: { width: "100%", alignSelf: "center", paddingTop: 16, paddingBottom: 28, gap: 16 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10 },
  loading: { color: STUDIO.muted, fontSize: 11, fontWeight: "700" },
  messageBox: { padding: 10 },
  messageText: { color: STUDIO.text, fontSize: 11, lineHeight: 16, fontWeight: "700" },
  batchCard: { padding: 11, gap: 9 },
  batchHeader: { gap: 10 },
  batchTitle: { color: STUDIO.text, fontSize: 16, fontWeight: "700" },
  batchMeta: { color: STUDIO.muted, fontSize: 13, lineHeight: 19, fontWeight: "500", marginTop: 3 },
  batchActions: { flexDirection: "row", flexWrap: "wrap", gap: 7, alignItems: "center" },
  characterCard: { padding: 14, gap: 12 },
  identityRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  characterContent: { gap: 12 },
  mediaBox: { width: "100%", aspectRatio: 4 / 3, borderRadius: 13, overflow: "hidden", backgroundColor: STUDIO.bg, borderWidth: 1, borderColor: STUDIO.border },
  image: { width: "100%", height: "100%" },
  placeholder: { width: 60, height: 60, borderRadius: 12, backgroundColor: STUDIO.surfaceSoft, borderWidth: 1, borderColor: STUDIO.border, alignItems: "center", justifyContent: "center" },
  details: { flex: 1, minWidth: 0, gap: 4 },
  name: { color: STUDIO.text, fontSize: 18, lineHeight: 24, fontWeight: "700" },
  meta: { color: STUDIO.muted, fontSize: 13, lineHeight: 18, fontWeight: "500" },
  status: { color: STUDIO.muted, fontSize: 14, lineHeight: 20 },
  choiceBox: { borderTopWidth: 1, borderTopColor: STUDIO.border, paddingTop: 12, gap: 8 },
  choiceTitle: { color: STUDIO.text, fontSize: 15, lineHeight: 20, fontWeight: "700" },
  choiceMeta: { color: STUDIO.muted, fontSize: 13, lineHeight: 19 },
  choiceRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choiceButton: { flexGrow: 1, flexBasis: 100, minHeight: 48, borderWidth: 1, borderColor: STUDIO.border, borderRadius: 10, alignItems: "center", justifyContent: "center", padding: 10, backgroundColor: STUDIO.surfaceSoft },
  choiceButtonText: { color: STUDIO.text, fontSize: 15, lineHeight: 20, fontWeight: "700", textAlign: "center" },
  priceLine: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  priceLabel: { color: STUDIO.muted, fontSize: 13, fontWeight: "600" },
  priceValue: { color: STUDIO.accentText, fontSize: 16, lineHeight: 22, fontWeight: "700" },
  promptLine: { gap: 4 },
  promptLabel: { color: STUDIO.muted, fontSize: 13, fontWeight: "600" },
  promptText: { color: STUDIO.muted, fontSize: 14, lineHeight: 20 },
  attempt: { color: STUDIO.muted, fontSize: 12, lineHeight: 18 },
  actionRail: { width: "100%", gap: 8 },
  reuseAction: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: STUDIO.border, backgroundColor: STUDIO.surfaceSoft },
  reuseCopy: { flex: 1, minWidth: 0, gap: 3 },
  reuseTitle: { color: STUDIO.text, fontSize: 14, fontWeight: "700" },
  reuseMeta: { color: STUDIO.muted, fontSize: 12, lineHeight: 17 },
  disabled: { opacity: 0.42 },
  footerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingHorizontal: 2 },
  footerTitle: { color: STUDIO.text, fontSize: 12, lineHeight: 16, fontWeight: "900" },
  footerMeta: { color: STUDIO.muted, fontSize: 11, lineHeight: 15, fontWeight: "800" },
  pressed: { opacity: 0.75 },
});
