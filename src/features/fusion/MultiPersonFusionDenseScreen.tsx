import { router } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import {
  CompactButton,
  Divider,
  ProgressLine,
  SectionLabel,
  StatusPill,
  STUDIO,
  StudioHero,
  Surface,
  useStudioViewport,
} from "../../core/studio/DenseStudioUI";
import {
  getStudioProductionPreflight,
  retryFusionStitch,
  userFacingStudioError,
  type StudioProductionPreflight,
} from "../../core/studio/productionExperience";
import DFHeader from "../../core/ui/DFHeader";
import { canReviseMedia, MAX_MEDIA_REVISIONS, mediaRevisionCount, openMediaRevisions, pendingActiveMediaReview, revisionTargets } from "../../core/studio/mediaRevisionPolicy";
import {
  advanceStudioWorkflow,
  dispatchSceneFusion,
  ensureStoryStudioWorkflow,
  fusionPricingConfirmations,
  fusionStages,
  getStoryWorkspace,
  getStudioWorkflow,
  previewSceneFusion,
  reviewStudioOutput,
  syncSceneFusion,
  type FusionPricingPreview,
  type FusionProgress,
  type FusionSyncResult,
  type StoryWorkspaceView,
  type StudioStageView,
  type StudioWorkflowView,
} from "./api/multiPersonStory";

type Props = {
  storyId: string;
  workflowId?:string;
  conversationMode?: "ordered_speaker_shots" | "shared_scene";
};
type StageMap<T> = Record<string, T>;

type ConfirmationState = {
  stage: StudioStageView;
  preview: FusionPricingPreview;
} | null;

function clean(value: unknown) {
  return String(value ?? "").trim();
}

function isChildSuccess(value: unknown) {
  return ["succeeded", "completed", "complete", "ready"].includes(clean(value).toLowerCase());
}

function numeric(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function creditsFromParent(preview: FusionPricingPreview | undefined): number | null {
  if (!preview) return null;
  const parent: any = preview.parent_quote ?? {};
  const pricing: any = parent.pricing ?? {};
  const summary: any = parent.pricing_summary ?? {};
  const meta: any = pricing.meta ?? {};
  const candidates = [
    meta.total_credits,
    pricing.total_credits,
    pricing.estimated_credits,
    pricing.credits,
    pricing?.summary?.total_credits,
    pricing?.summary?.estimated_credits,
    summary.total_credits,
    summary.estimated_credits,
    summary.credits,
  ];
  for (const value of candidates) {
    const parsed = numeric(value);
    if (parsed !== null && parsed >= 0) return parsed;
  }
  const text = clean(
    summary.display_total ||
      summary.estimated_credits_label ||
      pricing?.summary?.display_total ||
      pricing?.summary?.estimated_credits_label ||
      pricing.display_total
  );
  const match = text.match(/([0-9]+(?:\.[0-9]+)?)/);
  return match ? Number(match[1]) : null;
}

function scenePrice(preview: FusionPricingPreview | undefined) {
  if (!preview) return { known: false, credits: 0, label: "", minutes: null as number | null };
  const credits = creditsFromParent(preview);
  const minutes = numeric(preview.parent_quote?.billable_minutes);
  return {
    known: credits !== null,
    credits: credits ?? 0,
    label: credits === null ? "Scene price ready" : `${credits} credit${credits === 1 ? "" : "s"}`,
    minutes,
  };
}

function formatDuration(seconds: number | null | undefined) {
  if (seconds === null || seconds === undefined || !Number.isFinite(Number(seconds))) return "";
  const value = Math.max(0, Math.round(Number(seconds)));
  if (value < 60) return value <= 10 ? "a few seconds" : `about ${value} sec`;
  const minutes = Math.max(1, Math.round(value / 60));
  return `about ${minutes} min`;
}

function progressCopy(progress: FusionProgress | null | undefined, fallbackTotal: number, fallbackDone: number) {
  const total = Math.max(0, Number(progress?.total_jobs ?? fallbackTotal ?? 0));
  const completed = Math.max(0, Number(progress?.completed_jobs ?? fallbackDone ?? 0));
  const processing = Math.max(0, Number(progress?.processing_jobs ?? 0));
  const queued = Math.max(0, Number(progress?.queued_jobs ?? Math.max(0, total - completed - processing)));
  const reused = Math.max(0, Number(progress?.reused_jobs ?? 0));
  const phase = clean(progress?.phase || "video_generation").toLowerCase();
  const eta = formatDuration(progress?.estimated_remaining_seconds);
  const confidence = clean(progress?.estimated_completion_confidence).toLowerCase();

  if (phase === "ready_for_review") {
    return {
      title: "Your scene is ready for review",
      meta: `${completed || total}/${total || completed} clips ready${reused ? ` • ${reused} reused` : ""}.`,
      eta: "",
    };
  }
  if (phase === "scene_stitch") {
    return {
      title: "All clips are ready — assembling your scene",
      meta: `${completed || total}/${total || completed} clips complete${reused ? ` • ${reused} reused` : ""}. desifaces is joining them in story order.`,
      eta: eta ? `${confidence === "low" ? "Early estimate: " : ""}${eta} remaining` : "Assembly is the final step.",
    };
  }
  return {
    title: `Creating ${total || fallbackTotal} dialogue clips in parallel`,
    meta: `${completed} ready • ${processing} processing • ${queued} queued${reused ? ` • ${reused} reused` : ""}. Completed clips are preserved.`,
    eta: eta
      ? `${confidence === "low" ? "Early estimate: " : "Estimated: "}${eta} remaining`
      : "Timing will become more accurate as clips finish.",
  };
}

function FinalVideoPlayer({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = false;
  });
  return <VideoView player={player} style={styles.video} nativeControls contentFit="contain" />;
}

function ReadinessItem({ label, value, ready }: { label: string; value: string; ready: boolean }) {
  return (
    <View style={styles.readinessItem}>
      <View style={[styles.readinessDot, ready && styles.readinessDotReady]}>
        <Text style={styles.readinessCheck}>{ready ? "✓" : ""}</Text>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.readinessLabel}>{label}</Text>
        <Text style={styles.readinessValue}>{value}</Text>
      </View>
    </View>
  );
}

export default function MultiPersonFusionDenseScreen({
  storyId,
  workflowId,
  conversationMode = "ordered_speaker_shots",
}: Props) {
  const viewport = useStudioViewport();
  const [workspace, setWorkspace] = useState<StoryWorkspaceView | null>(null);
  const [workflow, setWorkflow] = useState<StudioWorkflowView | null>(null);
  const [preflight, setPreflight] = useState<StudioProductionPreflight | null>(null);
  const [previews, setPreviews] = useState<StageMap<FusionPricingPreview>>({});
  const [syncs, setSyncs] = useState<StageMap<FusionSyncResult>>({});
  const [busy, setBusy] = useState<StageMap<boolean>>({});
  const [expandedPrices, setExpandedPrices] = useState<StageMap<boolean>>({});
  const [processingConsent, setProcessingConsent] = useState(false);
  const [confirmation, setConfirmation] = useState<ConfirmationState>(null);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const revisionInProgress = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const refreshPreflight = useCallback(async (workflowId: string) => {
    const next = await getStudioProductionPreflight(workflowId);
    if (mounted.current) setPreflight(next);
    return next;
  }, []);

  const load = useCallback(async (quiet = false) => {
    if (!storyId) return;
    if (!quiet) setLoading(true);
    setMessage("");
    try {
      const [nextWorkspace, initialWorkflow] = await Promise.all([
        getStoryWorkspace(storyId),
        ensureStoryStudioWorkflow(storyId, conversationMode,workflowId),
      ]);
      let latestWorkflow = initialWorkflow;
      const recovered: StageMap<FusionSyncResult> = {};
      const recoverable = fusionStages(initialWorkflow).filter((stage) =>
        ["generating", "awaiting_review", "approved"].includes(stage.state)
      );
      if (recoverable.length) {
        const settled = await Promise.allSettled(
          recoverable.map((stage) => syncSceneFusion(initialWorkflow.workflow_id, stage.stage_run_id))
        );
        settled.forEach((result, index) => {
          if (result.status === "fulfilled") {
            recovered[recoverable[index].stage_run_id] = result.value;
            latestWorkflow = result.value.workflow || latestWorkflow;
          }
        });
      }
      const nextPreflight = await getStudioProductionPreflight(latestWorkflow.workflow_id);
      if (!mounted.current) return;
      setWorkspace(nextWorkspace);
      setWorkflow(latestWorkflow);
      setPreflight(nextPreflight);
      setSyncs((current) => ({ ...current, ...recovered }));
    } catch (error) {
      if (mounted.current) setMessage(userFacingStudioError(error));
    } finally {
      if (mounted.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [conversationMode, storyId,workflowId]);

  useEffect(() => { void load(); }, [load]);

  const stages = useMemo(() => fusionStages(workflow), [workflow]);
  const sceneById = useMemo(() => {
    const map = new Map<string, any>();
    (workspace?.scenes ?? []).forEach((scene: any) => {
      const id = clean(scene?.scene_id || scene?.id);
      if (id) map.set(id, scene);
    });
    return map;
  }, [workspace]);

  const syncStage = useCallback(async (stage: StudioStageView, quiet = false) => {
    if (!workflow || revisionInProgress.current) return;
    if (!quiet) setBusy((current) => ({ ...current, [stage.stage_run_id]: true }));
    try {
      const result = await syncSceneFusion(workflow.workflow_id, stage.stage_run_id);
      if (!mounted.current || revisionInProgress.current) return;
      setSyncs((current) => ({ ...current, [stage.stage_run_id]: result }));
      setWorkflow(result.workflow);
      await refreshPreflight(workflow.workflow_id);
    } catch (error) {
      if (!quiet) setMessage(userFacingStudioError(error));
      if (workflow) {
        const authoritative = await getStudioWorkflow(workflow.workflow_id).catch(() => null);
        if (authoritative && mounted.current && !revisionInProgress.current) {
          setWorkflow(authoritative);
          await refreshPreflight(authoritative.workflow_id).catch(() => null);
        }
      }
    } finally {
      if (mounted.current && !quiet) setBusy((current) => ({ ...current, [stage.stage_run_id]: false }));
    }
  }, [refreshPreflight, workflow]);

  useEffect(() => {
    if (!workflow) return;
    const generating = fusionStages(workflow).filter((stage) => stage.state === "generating");
    if (!generating.length) return;
    const timer = setInterval(() => generating.forEach((stage) => void syncStage(stage, true)), 3600);
    return () => clearInterval(timer);
  }, [syncStage, workflow]);

  const checkPrice = useCallback(async (stage: StudioStageView) => {
    if (!workflow) return;
    if (!processingConsent) {
      setMessage("Confirm secure video processing first. Nothing is sent for scene creation until you approve it.");
      return;
    }
    setBusy((current) => ({ ...current, [stage.stage_run_id]: true }));
    setMessage("");
    try {
      const preview = await previewSceneFusion(workflow.workflow_id, stage.stage_run_id, true);
      if (mounted.current) setPreviews((current) => ({ ...current, [stage.stage_run_id]: preview }));
    } catch (error) {
      setMessage(userFacingStudioError(error));
    } finally {
      if (mounted.current) setBusy((current) => ({ ...current, [stage.stage_run_id]: false }));
    }
  }, [processingConsent, workflow]);

  const confirmRender = useCallback(async (stage: StudioStageView, preview: FusionPricingPreview) => {
    if (!workflow) return;
    setConfirmation(null);
    setBusy((current) => ({ ...current, [stage.stage_run_id]: true }));
    setMessage("");
    try {
      if (stage.state === "failed" && preview.required_child_count === 0) {
        await retryFusionStitch(workflow.workflow_id, stage.stage_run_id);
      } else {
        const confirmations = fusionPricingConfirmations(preview);
        await dispatchSceneFusion(workflow.workflow_id, stage.stage_run_id, confirmations, true);
      }
      const next = await getStudioWorkflow(workflow.workflow_id);
      if (!mounted.current) return;
      setWorkflow(next);
      setPreviews((current) => {
        const copy = { ...current };
        delete copy[stage.stage_run_id];
        return copy;
      });
      await refreshPreflight(workflow.workflow_id);
    } catch (error) {
      setMessage(userFacingStudioError(error));
    } finally {
      if (mounted.current) setBusy((current) => ({ ...current, [stage.stage_run_id]: false }));
    }
  }, [refreshPreflight, workflow]);

  const requestRevisions = useCallback((candidates: StudioStageView[]) => {
    if (!workflow || Object.values(busy).some(Boolean) || revisionInProgress.current) return;
    const targets = revisionTargets(candidates);
    if (!targets.length) return;
    const id = workflow.workflow_id;
    Alert.alert(
      "Revise video?",
      `${targets.length} scene(s) will reopen for revision. Each replacement requires a fresh price and confirmation. Approved Face and Audio remain locked and reused.`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "Open revision", onPress: () => void (async () => {
          if (revisionInProgress.current || !mounted.current) return;
          revisionInProgress.current = true;
          setBusy(current => ({ ...current, ...Object.fromEntries(targets.map(target => [target.stageId, true])) }));
          setMessage("");
          try {
            const count = await openMediaRevisions({
              workflowId: id, targets, load: getStudioWorkflow,
              revise: reviewId => reviewStudioOutput(reviewId, "revise"),
              onWorkflow: setWorkflow,
              isActive: () => mounted.current,
              onRevised: stageId => {
                setPreviews(current => { const copy = { ...current }; delete copy[stageId]; return copy; });
                setSyncs(current => { const copy = { ...current }; delete copy[stageId]; return copy; });
              },
            });
            if (mounted.current) setMessage(`${count} revision(s) opened. Check a fresh price and confirm before creating replacement video.`);
            await refreshPreflight(id);
          } catch (error) {
            if (mounted.current) setMessage(userFacingStudioError(error));
          } finally {
            revisionInProgress.current = false;
            if (mounted.current) setBusy(current => ({ ...current, ...Object.fromEntries(targets.map(target => [target.stageId, false])) }));
          }
        })() },
      ]
    );
  }, [busy, refreshPreflight, workflow]);

  const review = useCallback(async (stage: StudioStageView) => {
    if (!workflow || revisionInProgress.current || busy[stage.stage_run_id]) return;
    setBusy(current => ({ ...current, [stage.stage_run_id]: true }));
    setMessage("");
    try {
      const authoritative = await getStudioWorkflow(workflow.workflow_id);
      const current = fusionStages(authoritative).find(item => item.stage_run_id === stage.stage_run_id);
      const pending = pendingActiveMediaReview(current);
      if (!pending || pending.review_item_id !== pendingActiveMediaReview(stage)?.review_item_id) {
        setWorkflow(authoritative);
        setMessage("The latest scene state has been loaded. Review the current candidate before approval.");
        return;
      }
      const reviewed = await reviewStudioOutput(pending.review_item_id, "approved");
      const next = await advanceStudioWorkflow(reviewed.workflow_id).catch(() => reviewed);
      if (!mounted.current) return;
      setWorkflow(next);
      await refreshPreflight(next.workflow_id);
    } catch (error) {
      setMessage(userFacingStudioError(error));
    } finally {
      if (mounted.current) setBusy(current => ({ ...current, [stage.stage_run_id]: false }));
    }
  }, [busy, refreshPreflight, workflow]);

  const openMenu = useCallback(() => {
    router.push({ pathname: "/(tabs)/dashboard" as any, params: { openMenu: "1", menu_nonce: `${Date.now()}`, menu_source: "story_fusion" } } as any);
  }, []);
  const openPlan = useCallback(() => {
    router.push({ pathname: "/(tabs)/billing" as any, params: { intent: "manage", source: "story_fusion" } } as any);
  }, []);

  if (loading && !workflow) {
    return (
      <View style={styles.safe}>
        <DFHeader subtitle="Fusion Studio" onMenuPress={openMenu} onPressMeta={openPlan} />
        <View style={styles.center}><ActivityIndicator size="large" color={STUDIO.accent} /><Text style={styles.helper}>Preparing your scene…</Text></View>
      </View>
    );
  }

  const approvedScenes = stages.filter((stage) => stage.state === "approved").length;
  const revisableCount = stages.filter(canReviseMedia).length;
  const anyBusy = Object.values(busy).some(Boolean);
  const complete = clean(workflow?.state).toLowerCase() === "completed";
  const faceReady = Boolean(preflight?.face?.total) && preflight?.face?.approved === preflight?.face?.total;
  const audioReady = Boolean(preflight?.audio?.total) && preflight?.audio?.approved === preflight?.audio?.total;
  const voicesReady = Boolean(preflight?.audio?.speakers_ready);
  const fusionCurrent = workflow?.current_stage === "fusion" || complete;
  const readyForScene = faceReady && audioReady && voicesReady && fusionCurrent;

  return (
    <View style={styles.safe}>
      <DFHeader subtitle="Fusion Studio" onMenuPress={openMenu} onPressMeta={openPlan} />
      <ScrollView
        contentContainerStyle={[styles.content, { maxWidth: viewport.contentMaxWidth, paddingHorizontal: viewport.horizontalPadding }]}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={STUDIO.accent} onRefresh={() => { setRefreshing(true); void load(true); }} />}
      >
        <StudioHero
          eyebrow="STORY • FUSION"
          title={workspace?.title || "Create your scene"}
          subtitle="Bring the approved cast, voices and dialogue together into the final talking-video scene. Independent clips are created in parallel, then assembled in story order."
          right={<ProgressLine current={approvedScenes} total={stages.length} label="Scenes" />}
        />

        {message ? <Surface style={styles.messageBox} accent><Text style={styles.messageText}>{message}</Text></Surface> : null}

        <Surface style={styles.readinessCard} accent={readyForScene}>
          <View style={styles.readinessHeader}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.readinessTitle}>{readyForScene ? "Ready to create" : "Production readiness"}</Text>
              <Text style={styles.readinessMeta}>
                {readyForScene ? "Everything you approved is locked and will be reused." : "Finish the highlighted upstream step before scene creation."}
              </Text>
            </View>
            {readyForScene ? <StatusPill value="READY" tone="success" /> : <StatusPill value="WAITING" tone="neutral" />}
          </View>
          <View style={styles.readinessGrid}>
            <ReadinessItem label="Cast" value={`${preflight?.face?.approved ?? 0}/${preflight?.face?.total ?? 0} locked`} ready={faceReady} />
            <ReadinessItem label="Voices" value={voicesReady ? "Character voices ready" : "Needs attention"} ready={voicesReady} />
            <ReadinessItem label="Dialogue" value={`${preflight?.audio?.approved ?? 0}/${preflight?.audio?.total ?? 0} approved`} ready={audioReady} />
            <ReadinessItem label="Scene" value={fusionCurrent ? "Ready for production" : `Waiting for ${workflow?.current_stage || "upstream work"}`} ready={fusionCurrent} />
          </View>
        </Surface>

        <Surface style={styles.consentCard} accent={processingConsent}>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: processingConsent }}
            onPress={() => {
              const next = !processingConsent;
              setProcessingConsent(next);
              if (!next) setPreviews({});
            }}
            style={({ pressed }) => [styles.consent, pressed && styles.pressed]}
          >
            <View style={[styles.checkbox, processingConsent && styles.checkboxActive]}>
              <Text style={styles.checkmark}>{processingConsent ? "✓" : ""}</Text>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.consentTitle}>Allow secure video processing</Text>
              <Text style={styles.consentMeta}>
                Your approved Face and Audio may be securely processed by the configured video-generation service. Nothing is sent until you confirm scene creation.
              </Text>
            </View>
          </Pressable>
        </Surface>

        <SectionLabel title="Scene production" meta={`${approvedScenes}/${stages.length} approved`} />
        {revisableCount ? <CompactButton label={`Revise All (${revisableCount})`} onPress={() => requestRevisions(stages)} disabled={anyBusy} fill /> : null}

        {stages.map((stage, index) => {
          const scene = sceneById.get(clean(stage.scene_id));
          const preview = previews[stage.stage_run_id];
          const sync = syncs[stage.stage_run_id];
          const progress = sync?.progress;
          const isBusy = Boolean(busy[stage.stage_run_id]) || revisionInProgress.current;
          const canReview = stage.state === "awaiting_review" && Boolean(pendingActiveMediaReview(stage));
          const canPrice = ["pending", "ready", "failed", "rejected"].includes(stage.state) && readyForScene;
          const videoUrl = clean(sync?.video_url);
          const children = sync?.children ?? [];
          const sceneTitle = clean(scene?.title || scene?.name) || `Scene ${index + 1}`;
          const turnCount = Number(preview?.turn_count || progress?.total_jobs || scene?.dialogue?.length || children.length || 0);
          const childSuccess = Number(progress?.completed_jobs ?? children.filter((child: any) => isChildSuccess(child?.status) && clean(child?.video_url)).length);
          const allChildrenRendered = turnCount > 0 && childSuccess >= turnCount;
          const stitching = stage.state === "generating" && (clean(progress?.phase) === "scene_stitch" || (allChildrenRendered && !videoUrl));
          const price = scenePrice(preview);
          const preservedCount = Number(preview?.preserved_child_count || 0);
          const requiredCount = Number(preview?.required_child_count ?? preview?.children?.length ?? 0);
          const retrySubset = Boolean(preview && preservedCount > 0 && requiredCount > 0);
          const stitchOnly = Boolean(preview && stage.state === "failed" && requiredCount === 0);
          const expanded = Boolean(expandedPrices[stage.stage_run_id]);
          const live = progressCopy(progress, turnCount, childSuccess);

          return (
            <Surface key={stage.stage_run_id} accent={stage.state === "approved"} style={styles.sceneCard}>
              <View style={styles.sceneHeader}>
                <View style={styles.sceneNumber}><Text style={styles.sceneNumberText}>{index + 1}</Text></View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.sceneTitle} numberOfLines={2}>{sceneTitle}</Text>
                  <Text style={styles.sceneMeta}>
                    {turnCount} dialogue clip{turnCount === 1 ? "" : "s"} • approved Face and Audio reused • one scene price
                  </Text>
                </View>
                <StatusPill
                  value={stitching ? "ASSEMBLING" : stage.state === "awaiting_review" ? "READY TO REVIEW" : stage.state === "failed" ? "NEEDS RETRY" : stage.state === "approved" ? "APPROVED" : stage.state === "generating" ? "CREATING" : "READY"}
                  tone={stage.state === "approved" ? "success" : stage.state === "failed" ? "danger" : stage.state === "awaiting_review" ? "accent" : "neutral"}
                />
              </View>

              {stage.state === "generating" ? (
                <View
                  style={styles.productionProgress}
                  accessible
                  accessibilityRole="progressbar"
                  accessibilityLabel={live.title}
                  accessibilityValue={{ min: 0, max: Math.max(1, turnCount), now: Math.min(turnCount, childSuccess) }}
                >
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.progressTitle}>{live.title}</Text>
                    <Text style={styles.progressMeta}>{live.meta}</Text>
                    <Text style={styles.progressEta}>{live.eta}</Text>
                    <Text style={styles.progressReassurance}>You can continue working. Completed clips are kept and will not be regenerated.</Text>
                  </View>
                  <ProgressLine current={childSuccess} total={turnCount} label="Clips" />
                </View>
              ) : null}

              {preview ? (
                <View style={styles.priceCard}>
                  <View style={styles.priceHeader}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.priceKicker}>{stitchOnly ? "ASSEMBLY RECOVERY" : retrySubset ? "SCENE RETRY PRICE" : "SCENE PRICE"}</Text>
                      <Text style={styles.priceTotal}>{price.label}</Text>
                      <Text style={styles.priceExplain}>
                        {stitchOnly
                          ? "All dialogue clips are already complete. Retry only scene assembly; no new video generation is required."
                          : retrySubset
                            ? `${preservedCount} completed clip${preservedCount === 1 ? " is" : "s are"} reused and ${requiredCount} clip${requiredCount === 1 ? " is" : "s are"} generated. Pricing remains one logical scene quote — child clips are never charged separately.`
                            : `${requiredCount} dialogue clip${requiredCount === 1 ? "" : "s"} will be created in parallel and assembled into one scene. Child clips are included in this scene price and have no separate charge.`}
                      </Text>
                      {price.minutes ? <Text style={styles.priceBillingBasis}>{price.minutes} billable minute{price.minutes === 1 ? "" : "s"} • provider-neutral customer price</Text> : null}
                    </View>
                    {preview.children.length > 0 ? (
                      <Pressable onPress={() => setExpandedPrices((current) => ({ ...current, [stage.stage_run_id]: !expanded }))}>
                        <Text style={styles.detailsToggle}>{expanded ? "Hide clips" : "See clips"}</Text>
                      </Pressable>
                    ) : null}
                  </View>
                  {expanded ? (
                    <View style={styles.priceDetails}>
                      {preview.children
                        .slice()
                        .sort((a, b) => Number(a.sequence_no || 0) - Number(b.sequence_no || 0))
                        .map((child) => (
                          <View key={child.dialogue_turn_id} style={styles.priceDetailRow}>
                            <Text style={styles.priceDetailName} numberOfLines={1}>{child.display_name || "Dialogue"}</Text>
                            <Text style={styles.priceDetailValue}>Included • no separate charge</Text>
                          </View>
                        ))}
                    </View>
                  ) : null}
                </View>
              ) : null}

              {videoUrl ? (
                <View style={styles.finalMedia}>
                  <Text style={styles.finalMediaTitle}>Your scene is ready</Text>
                  <FinalVideoPlayer uri={videoUrl} />
                  <CompactButton
                    label="Open in Viewer"
                    fill
                    onPress={() => router.push({
                      pathname: "/(tabs)/media/viewer" as any,
                      params: {
                        type: "video",
                        stage: "video_done",
                        video_url: videoUrl,
                        title: "Fusion Video",
                        subtitle: workspace?.title || "Story scene",
                      },
                    } as any)}
                  />
                  <Text style={styles.finalMediaMeta}>Review the complete scene before approval. Your Face and Audio remain locked if you choose Revise Scene.</Text>
                </View>
              ) : null}

              <View style={styles.actions}>
                {isBusy ? <ActivityIndicator size="small" color={STUDIO.accent} /> : null}
                {canPrice && !preview ? (
                  <CompactButton label={stage.state === "failed" ? "Check retry price" : stage.state === "rejected" ? "Price new scene version" : "Check scene price"} onPress={() => void checkPrice(stage)} disabled={isBusy || !processingConsent} fill />
                ) : null}
                {canPrice && preview ? (
                  <>
                    <CompactButton
                      label={stitchOnly ? "Retry assembly" : retrySubset ? "Retry scene" : stage.state === "rejected" ? "Create new scene version" : "Create scene"}
                      onPress={() => setConfirmation({ stage, preview })}
                      disabled={isBusy || !processingConsent}
                      tone="primary"
                      fill
                    />
                    {!stitchOnly ? <CompactButton label="Refresh price" onPress={() => void checkPrice(stage)} disabled={isBusy || !processingConsent} fill /> : null}
                  </>
                ) : null}
                {stage.state === "generating" ? <CompactButton label="Refresh progress" onPress={() => void syncStage(stage)} disabled={isBusy} fill /> : null}
                {canReview ? (
                  <>
                    <CompactButton label="Approve story scene" onPress={() => void review(stage)} disabled={isBusy} tone="primary" fill />
                    <Text style={styles.helper}>{mediaRevisionCount(stage)}/{MAX_MEDIA_REVISIONS} revisions used</Text>
                    <CompactButton
                      label={canReviseMedia(stage) ? "Revise scene" : "Limit reached"}
                      onPress={() => requestRevisions([stage])}
                      disabled={anyBusy || !canReviseMedia(stage)}
                      fill
                    />
                  </>
                ) : null}
                {stage.state === "approved" ? <StatusPill value="SCENE LOCKED" tone="success" /> : null}
              </View>
            </Surface>
          );
        })}

        <Divider />
        <View style={styles.footerRow}>
          <Text style={styles.footerTitle}>{complete ? "Story production complete" : "Fusion in progress"}</Text>
          <Text style={styles.footerMeta}>{approvedScenes}/{stages.length} approved</Text>
        </View>
      </ScrollView>

      <Modal visible={Boolean(confirmation)} transparent animationType="fade" onRequestClose={() => setConfirmation(null)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.confirmationCard}>
            {confirmation ? (() => {
              const price = scenePrice(confirmation.preview);
              const preserved = Number(confirmation.preview.preserved_child_count || 0);
              const required = Number(confirmation.preview.required_child_count ?? confirmation.preview.children.length);
              const stitchOnly = confirmation.stage.state === "failed" && required === 0;
              const retrySubset = preserved > 0 && required > 0;
              return (
                <>
                  <Text style={styles.confirmationEyebrow}>{stitchOnly ? "ASSEMBLY RECOVERY" : retrySubset ? "SCENE RETRY" : "READY TO CREATE"}</Text>
                  <Text style={styles.confirmationTitle}>{stitchOnly ? "Retry scene assembly?" : "Create this scene?"}</Text>
                  <Text style={styles.confirmationPrice}>{price.label}</Text>
                  <Text style={styles.confirmationMeta}>
                    {stitchOnly
                      ? "All dialogue clips are already complete. This retries only assembly."
                      : retrySubset
                        ? `${preserved} completed clip${preserved === 1 ? " will" : "s will"} be reused and ${required} unfinished clip${required === 1 ? " will" : "s will"} be generated in parallel. This is one logical scene price.`
                        : `${required} ordered dialogue clip${required === 1 ? "" : "s"} will be created in parallel and assembled into one scene. There are no separate child charges.`}
                  </Text>
                  <Text style={styles.confirmationGuarantee}>Approved Face and Audio are reused. Nothing upstream is regenerated.</Text>
                  <View style={styles.confirmationActions}>
                    <CompactButton label="Cancel" onPress={() => setConfirmation(null)} fill />
                    <CompactButton label={stitchOnly ? "Retry assembly" : "Confirm & create"} onPress={() => void confirmRender(confirmation.stage, confirmation.preview)} tone="primary" fill />
                  </View>
                </>
              );
            })() : null}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: STUDIO.bg },
  content: { width: "100%", alignSelf: "center", paddingTop: 10, paddingBottom: 120, gap: 10 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10 },
  helper: { color: STUDIO.muted, fontSize: 11, fontWeight: "700" },
  messageBox: { padding: 10 },
  messageText: { color: STUDIO.text, fontSize: 11, lineHeight: 16, fontWeight: "700" },
  readinessCard: { padding: 11, gap: 10 },
  readinessHeader: { flexDirection: "row", alignItems: "flex-start", gap: 9 },
  readinessTitle: { color: STUDIO.text, fontSize: 13, fontWeight: "900" },
  readinessMeta: { color: STUDIO.muted, fontSize: 11, lineHeight: 16, fontWeight: "700", marginTop: 2 },
  readinessGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  readinessItem: { minWidth: "46%", flexGrow: 1, flexBasis: 150, flexDirection: "row", alignItems: "center", gap: 8, padding: 8, borderRadius: 10, borderWidth: 1, borderColor: STUDIO.border, backgroundColor: STUDIO.surfaceSoft },
  readinessDot: { width: 20, height: 20, borderRadius: 10, borderWidth: 1, borderColor: STUDIO.border, alignItems: "center", justifyContent: "center" },
  readinessDotReady: { borderColor: "#3B9B68", backgroundColor: "rgba(59,155,104,0.16)" },
  readinessCheck: { color: "#8CE0AE", fontSize: 10, fontWeight: "900" },
  readinessLabel: { color: STUDIO.faint, fontSize: 10, lineHeight: 14, fontWeight: "900", letterSpacing: 0.2 },
  readinessValue: { color: STUDIO.text, fontSize: 11, lineHeight: 15, fontWeight: "800", marginTop: 1 },
  consentCard: { padding: 10 },
  consent: { flexDirection: "row", alignItems: "flex-start", gap: 9 },
  checkbox: { width: 23, height: 23, borderRadius: 7, borderWidth: 1, borderColor: STUDIO.border, alignItems: "center", justifyContent: "center", marginTop: 1 },
  checkboxActive: { backgroundColor: STUDIO.accentFill, borderColor: STUDIO.accentBorder },
  checkmark: { color: STUDIO.accent, fontSize: 12, fontWeight: "900" },
  consentTitle: { color: STUDIO.text, fontSize: 13, lineHeight: 18, fontWeight: "900" },
  consentMeta: { color: STUDIO.muted, fontSize: 11, lineHeight: 16, fontWeight: "700", marginTop: 2 },
  sceneCard: { padding: 11, gap: 10 },
  sceneHeader: { flexDirection: "row", alignItems: "flex-start", gap: 9 },
  sceneNumber: { width: 32, height: 32, borderRadius: 10, borderWidth: 1, borderColor: STUDIO.border, backgroundColor: STUDIO.surfaceSoft, alignItems: "center", justifyContent: "center" },
  sceneNumberText: { color: STUDIO.accentText, fontSize: 13, fontWeight: "900" },
  sceneTitle: { color: STUDIO.text, fontSize: 15, lineHeight: 18, fontWeight: "900", letterSpacing: -0.15 },
  sceneMeta: { color: STUDIO.muted, fontSize: 11, lineHeight: 16, fontWeight: "700", marginTop: 2 },
  productionProgress: { flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 12, backgroundColor: STUDIO.surfaceSoft, borderWidth: 1, borderColor: STUDIO.accentBorder },
  progressTitle: { color: STUDIO.text, fontSize: 13, lineHeight: 18, fontWeight: "900" },
  progressMeta: { color: STUDIO.muted, fontSize: 11, lineHeight: 16, fontWeight: "700", marginTop: 3 },
  progressEta: { color: STUDIO.accentText, fontSize: 11, lineHeight: 16, fontWeight: "900", marginTop: 3 },
  progressReassurance: { color: STUDIO.faint, fontSize: 10, lineHeight: 14, fontWeight: "700", marginTop: 3 },
  priceCard: { borderRadius: 11, borderWidth: 1, borderColor: STUDIO.accentBorder, backgroundColor: STUDIO.accentFill, padding: 10, gap: 8 },
  priceHeader: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  priceKicker: { color: STUDIO.accentText, fontSize: 10, lineHeight: 14, fontWeight: "900", letterSpacing: 0.2 },
  priceTotal: { color: STUDIO.text, fontSize: 17, lineHeight: 21, fontWeight: "900", marginTop: 2 },
  priceExplain: { color: STUDIO.muted, fontSize: 11, lineHeight: 16, fontWeight: "700", marginTop: 2 },
  priceBillingBasis: { color: STUDIO.accentText, fontSize: 10, lineHeight: 14, fontWeight: "800", marginTop: 4 },
  detailsToggle: { color: STUDIO.accentText, fontSize: 11, lineHeight: 15, fontWeight: "900", paddingVertical: 4 },
  priceDetails: { gap: 5, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: STUDIO.border, paddingTop: 7 },
  priceDetailRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  priceDetailName: { flex: 1, color: STUDIO.text, fontSize: 11, lineHeight: 15, fontWeight: "700" },
  priceDetailValue: { color: STUDIO.accentText, fontSize: 11, lineHeight: 15, fontWeight: "900" },
  finalMedia: { gap: 7 },
  finalMediaTitle: { color: STUDIO.text, fontSize: 12, fontWeight: "900" },
  video: { width: "100%", aspectRatio: 16 / 9, borderRadius: 12, backgroundColor: "#000" },
  finalMediaMeta: { color: STUDIO.muted, fontSize: 11, lineHeight: 16, fontWeight: "700" },
  actions: { width: "100%", gap: 7 },
  footerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingHorizontal: 2 },
  footerTitle: { color: STUDIO.text, fontSize: 11, fontWeight: "900" },
  footerMeta: { color: STUDIO.muted, fontSize: 10, fontWeight: "800" },
  modalBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.78)", justifyContent: "center", padding: 18 },
  confirmationCard: { width: "100%", maxWidth: 520, alignSelf: "center", borderRadius: 18, borderWidth: 1, borderColor: STUDIO.accentBorder, backgroundColor: STUDIO.raised, padding: 16, gap: 9 },
  confirmationEyebrow: { color: STUDIO.accentText, fontSize: 10, lineHeight: 14, fontWeight: "900", letterSpacing: 0.2 },
  confirmationTitle: { color: STUDIO.text, fontSize: 15, lineHeight: 20, fontWeight: "900" },
  confirmationPrice: { color: STUDIO.accentText, fontSize: 20, lineHeight: 25, fontWeight: "900" },
  confirmationMeta: { color: STUDIO.muted, fontSize: 12, lineHeight: 17, fontWeight: "700" },
  confirmationGuarantee: { color: STUDIO.text, fontSize: 11, lineHeight: 16, fontWeight: "800" },
  confirmationActions: { width: "100%", gap: 8, marginTop: 4 },
  pressed: { opacity: 0.76 },
});