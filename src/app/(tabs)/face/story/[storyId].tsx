import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import { ensureStoryStudioWorkflow } from "../../../../core/studio/multiPersonWorkflow";
import { DF } from "../../../../core/theme/colors";
import DFHeader from "../../../../core/ui/DFHeader";
import MultiPersonAudioWorkspaceScreen from "../../../../features/audio/MultiPersonAudioWorkspaceScreen";
import { useAssistantContextOverride } from "../../../../features/assistant/AssistantContext";
import MultiPersonFaceSavedWorkScreen from "../../../../features/face/MultiPersonFaceSavedWorkScreen";
import SharedSceneSetupScreen from "../../../../features/face/SharedSceneSetupScreen";
import { getSharedSceneState } from "../../../../features/face/api/sharedScene";
import MultiPersonFusionDenseScreen from "../../../../features/fusion/MultiPersonFusionDenseScreen";
import SharedSceneFusionScreen from "../../../../features/fusion/SharedSceneFusionScreen";
import MultiPersonStoryFinalScreen from "../../../../features/story/MultiPersonStoryFinalScreen";

type StoryStage = "face" | "audio" | "fusion" | "story_final";

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function normalizeStage(value: string | undefined): StoryStage | null {
  const raw = String(value || "").trim().toLowerCase();
  return raw === "face" ||
    raw === "audio" ||
    raw === "fusion" ||
    raw === "story_final"
    ? raw
    : null;
}

function stageRank(stage: StoryStage | null) {
  if (stage === "story_final") return 4;
  if (stage === "fusion") return 3;
  if (stage === "audio") return 2;
  if (stage === "face") return 1;
  return 0;
}

export default function StoryStudioRoute() {
  const params = useLocalSearchParams<{
    storyId?: string | string[];
    stage?: string | string[];
    experience?: string | string[];
    workflowId?: string | string[];
    resumeOnly?: string | string[];
    groupPhotoId?:string|string[];
  }>();
  const storyId = String(one(params.storyId) || "").trim();
  const explicitStage = normalizeStage(one(params.stage));
  const requestedWorkflowId=String(one(params.workflowId)||"");
  const resumeOnly=one(params.resumeOnly)==="1";
  const [workflowId,setWorkflowId]=useState("");
  const requestedExperience = String(one(params.experience) || "").trim();
  const requestedConversationMode =
    requestedExperience === "shared_scene"
      ? "shared_scene"
      : requestedExperience === "separate_faces"
        ? "ordered_speaker_shots"
        : undefined;
  const [detectedConversationMode, setDetectedConversationMode] = useState<
    "ordered_speaker_shots" | "shared_scene" | ""
  >(requestedConversationMode || "");
  const sharedSceneMode = detectedConversationMode === "shared_scene";
  const [resolvedStage, setResolvedStage] = useState<StoryStage | null>(explicitStage);
  const [error, setError] = useState("");
  const [sharedPhase, setSharedPhase] = useState<string>("");
  const activeRef = useRef(true);

  useAssistantContextOverride(
    storyId
      ? {
          screen: resolvedStage ? `story_${resolvedStage}` : "story",
          storyId,
          experience: sharedSceneMode ? "shared_scene" : "separate_faces",
        }
      : null
  );

  const refreshCanonicalStage = useCallback(async () => {
    if (!storyId) return;
    const workflow = await ensureStoryStudioWorkflow(
      storyId,
      requestedConversationMode,
      requestedWorkflowId||workflowId,
      resumeOnly
    );
    const canonicalConversationMode =
      String(workflow?.metadata?.conversation_mode || "").trim() === "shared_scene"
        ? "shared_scene"
        : "ordered_speaker_shots";
    if (!activeRef.current) return;
    setWorkflowId(workflow.workflow_id);
    setDetectedConversationMode(canonicalConversationMode);

    if (canonicalConversationMode === "shared_scene") {
      const shared = await getSharedSceneState(workflow.workflow_id);
      if (!activeRef.current) return;
      const phase = String(shared?.phase || "").trim();
      setSharedPhase(phase);
      if (["people", "group_photo_source", "group_photo_prepare", "group_photo_map", "group_photo_approve", "group_photo_complete"].includes(phase)) {
        setResolvedStage("face");
        return;
      }
      if (phase === "audio") {
        setResolvedStage("audio");
        return;
      }
      if (phase === "video") {
        setResolvedStage("fusion");
        return;
      }
      if (phase === "final") {
        setResolvedStage("story_final");
        return;
      }
    }
    if (!activeRef.current) return;
    const hasStoryFinal = (workflow?.stages ?? []).some(
      (stage) =>
        stage.stage_type === "story_final" &&
        stage.scope_type === "story"
    );

    const canonical =
      hasStoryFinal &&
      String(workflow?.state || "").trim().toLowerCase() === "completed"
        ? "story_final"
        : normalizeStage(String(workflow?.current_stage || "")) || "face";
    setResolvedStage((current) => {
      const requested = current || explicitStage;
      return stageRank(canonical) > stageRank(requested) ? canonical : requested || canonical;
    });
  }, [explicitStage, requestedConversationMode, storyId,requestedWorkflowId,resumeOnly,workflowId]);

  useEffect(() => {
    activeRef.current = true;
    setError("");
    if (!storyId) {
      setError("Story id is required.");
      return () => {
        activeRef.current = false;
      };
    }
    void refreshCanonicalStage().catch((reason) => {
      if (activeRef.current) setError(String(reason?.message || "Unable to load Story Studio."));
    });
    // Child Studio screens already poll their active generation work. This route
    // only needs to discover canonical stage transitions, so keep the cadence light.
    const timer = setInterval(() => {
      void refreshCanonicalStage().catch(() => {});
    }, 4000);
    return () => {
      activeRef.current = false;
      clearInterval(timer);
    };
  }, [refreshCanonicalStage, storyId]);

  const openPlanScreen = useCallback(() => {
    try {
      router.push({
        pathname: "/(tabs)/billing" as any,
        params: { intent: "manage", source: "story_face" },
      } as any);
    } catch {
      router.push("/(tabs)/dashboard" as any);
    }
  }, []);

  const openHamburgerMenu = useCallback(() => {
    router.push({
      pathname: "/(tabs)/dashboard" as any,
      params: {
        openMenu: "1",
        menu_nonce: `${Date.now()}`,
        menu_source: "story_face",
      },
    } as any);
  }, []);

  if (!resolvedStage || !workflowId || error) {
    return (
      <View style={styles.center}>
        {error ? (
          <Text style={styles.error}>{error}</Text>
        ) : (
          <>
            <ActivityIndicator size="large" color="#F8B848" />
            <Text style={styles.loading}>Opening Story…</Text>
          </>
        )}
      </View>
    );
  }

  if (
    sharedSceneMode &&
    ["people", "group_photo_source", "group_photo_prepare", "group_photo_map", "group_photo_approve", "group_photo_complete"].includes(sharedPhase)
  ) {
    return (
      <View style={styles.safe}>
        <DFHeader subtitle="Group Photo Conversation" onMenuPress={openHamburgerMenu} onPressMeta={openPlanScreen} />
        <View style={styles.body}>
          <SharedSceneSetupScreen storyId={storyId} workflowId={workflowId} groupPhotoId={one(params.groupPhotoId)} />
        </View>
      </View>
    );
  }

  if (resolvedStage === "story_final") {
    return <MultiPersonStoryFinalScreen storyId={storyId} workflowId={workflowId} />;
  }

  if (resolvedStage === "audio") {
    return (
      <MultiPersonAudioWorkspaceScreen
        storyId={storyId} workflowId={workflowId}
        conversationMode={sharedSceneMode ? "shared_scene" : "ordered_speaker_shots"}
      />
    );
  }
  if (resolvedStage === "fusion") {
    return sharedSceneMode ? (
      <SharedSceneFusionScreen storyId={storyId} workflowId={workflowId} />
    ) : (
      <MultiPersonFusionDenseScreen
        storyId={storyId} workflowId={workflowId}
        conversationMode="ordered_speaker_shots"
      />
    );
  }

  return (
    <View style={styles.safe}>
      <DFHeader subtitle="Conversation Studio" onMenuPress={openHamburgerMenu} onPressMeta={openPlanScreen} />
      <View style={styles.body}>
        <MultiPersonFaceSavedWorkScreen storyId={storyId} workflowId={workflowId} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: (DF as any)?.night ?? "#0E0F14" },
  body: { flex: 1, minHeight: 0 },
  center: {
    flex: 1,
    backgroundColor: (DF as any)?.night ?? "#0E0F14",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
  },
  loading: { color: (DF as any)?.muted ?? "rgba(255,255,255,0.62)", fontSize: 13, fontWeight: "700" },
  error: { color: "#FFB4BD", fontSize: 13, lineHeight: 19, fontWeight: "700", textAlign: "center" },
});
