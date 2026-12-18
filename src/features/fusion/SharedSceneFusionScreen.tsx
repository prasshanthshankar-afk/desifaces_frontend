import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { router } from "expo-router";
import DFHeader from "../../core/ui/DFHeader";
import { STUDIO, StoryWorkflowProgress } from "../../core/studio/DenseStudioUI";
import { ensureStoryStudioWorkflow } from "../../core/studio/multiPersonWorkflow";
import MultiPersonFusionDenseScreen from "./MultiPersonFusionDenseScreen";
import {
  getSharedSceneState,
  saveSharedSceneVideoSettings,
  type SharedSceneWorkflowState,
} from "../face/api/sharedScene";

function clean(value: unknown) {
  return String(value ?? "").trim();
}

function errorText(error: any) {
  const detail = error?.body?.detail;
  if (typeof detail === "string") return detail;
  if (typeof detail?.message === "string") return detail.message;
  return clean(error?.message) || "Video direction could not be saved.";
}

export default function SharedSceneFusionScreen({ storyId, workflowId }: { storyId: string; workflowId?:string }) {
  const [state, setState] = useState<SharedSceneWorkflowState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [motion,setMotion]=useState<"static_video"|"cinematic_video">("static_video");
  const [prompt,setPrompt]=useState("Natural conversation. Animate only the mapped active speaker; preserve facial identity and background, with natural gestures and listener reactions.");

  const load = useCallback(async () => {
    const workflow = await ensureStoryStudioWorkflow(storyId, "shared_scene",workflowId);
    const canonical = await getSharedSceneState(workflow.workflow_id);
    setState(canonical);
  }, [storyId,workflowId]);

  useEffect(() => {
    void load().catch((reason) => setError(errorText(reason)));
  }, [load]);

  const save = useCallback(async () => {
    if (!state?.video?.stage_run_id || !prompt.trim()) return;
    if (state.video?.supported === false || state.people.speaker_count !== 2) {
      setError("Video conversation and lip-sync currently support 2 people only. Your group photo remains saved and reusable.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await saveSharedSceneVideoSettings(
        state.workflow_id,
        state.video.stage_run_id,
        {
          motion_mode: motion,
          camera_mode:motion==="cinematic_video"?"director_choice":"static",
          video_prompt: prompt.trim(),
        }
      );
      await load();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }, [load, state,motion,prompt]);

  if (!state) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={STUDIO.accent} />
        <Text style={styles.muted}>Loading conversation video setup…</Text>
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </View>
    );
  }

  if (state.video?.supported === false || state.people.speaker_count !== 2) {
    return (
      <View style={styles.root}>
        <DFHeader subtitle="Conversation Studio" onMenuPress={() => router.back()} />
        <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text style={styles.eyebrow}>GROUP PHOTO CONVERSATION</Text>
          <Text style={styles.title}>Group photo saved</Text>
          <Text style={styles.muted}>
            Video conversation and lip-sync currently support 2 people only. This {state.people.speaker_count}-person group photo remains available for image use and Saved Work.
          </Text>
          <View style={styles.notice}>
            <Text style={styles.noticeText}>
              Support for larger group conversations is planned for a future release.
            </Text>
          </View>
        </View>
        </ScrollView>
      </View>
    );
  }

  if (state.video.settings_saved) {
    return (
      <MultiPersonFusionDenseScreen
        storyId={storyId} workflowId={workflowId}
        conversationMode="shared_scene"
      />
    );
  }

  return (
    <View style={styles.root}>
      <DFHeader subtitle="Conversation Studio" onMenuPress={() => router.back()} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
      <StoryWorkflowProgress active="fusion" canonicalStage="fusion" />
      <View style={styles.card}>
        <Text style={styles.eyebrow}>GROUP PHOTO CONVERSATION</Text>
        <Text style={styles.title}>Choose conversation motion</Text>
        <Text style={styles.muted}>
          Save the motion direction before checking the video price. The approved group photo and speaker mapping stay locked.
        </Text>

        {(["static_video","cinematic_video"] as const).map(mode=><Pressable key={mode} accessibilityRole="button" accessibilityState={{selected:motion===mode}} disabled={busy} onPress={()=>setMotion(mode)} style={[styles.choice,motion===mode&&styles.choiceActive]}>
          <Text style={styles.choiceTitle}>{mode==="static_video"?"Static Video":"Cinematic Video"}</Text>
          <Text style={styles.choiceText}>{mode==="static_video"?"Stable camera and active-speaker lip-sync.":"Creative Director plans camera movement with natural conversation performance."}</Text>
        </Pressable>)}
        <Text style={styles.choiceTitle}>Performance direction</Text>
        <TextInput value={prompt} onChangeText={setPrompt} editable={!busy} multiline style={{color:STUDIO.text,borderWidth:1,borderColor:STUDIO.border,borderRadius:10,padding:12,minHeight:90}}/>
        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Pressable
          disabled={busy||!prompt.trim()}
          onPress={() => void save()}
          style={[styles.button, busy && styles.disabled]}
        >
          {busy ? (
            <ActivityIndicator color="#101010" />
          ) : (
            <Text style={styles.buttonText}>Save video direction & check price</Text>
          )}
        </Pressable>
      </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: STUDIO.bg,
  },
  content: { padding: 16, paddingBottom: 28, gap: 12 },
  center: {
    flex: 1,
    backgroundColor: STUDIO.bg,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    padding: 24,
  },
  card: {
    borderRadius: 18,
    borderWidth: 1,
    borderColor: STUDIO.border,
    backgroundColor: STUDIO.surface,
    padding: 14,
  },
  eyebrow: {
    color: STUDIO.accentText,
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.1,
  },
  title: {
    color: STUDIO.text,
    fontSize: 20,
    lineHeight: 25,
    fontWeight: "900",
    marginTop: 5,
  },
  muted: {
    color: STUDIO.muted,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 5,
  },
  choice: {
    borderRadius: 13,
    borderWidth: 1,
    borderColor: STUDIO.border,
    backgroundColor: STUDIO.surfaceSoft,
    padding: 11,
    marginTop: 10,
  },
  choiceActive: {
    borderColor: STUDIO.accentBorder,
    backgroundColor: STUDIO.accentFill,
  },
  choiceTitle: {
    color: STUDIO.text,
    fontSize: 12,
    fontWeight: "900",
  },
  choiceText: {
    color: STUDIO.muted,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 3,
  },
  notice: {
    marginTop: 10,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: STUDIO.border,
    backgroundColor: STUDIO.surfaceSoft,
    padding: 10,
  },
  noticeText: {
    color: STUDIO.muted,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: "700",
  },
  error: {
    color: "#FFC0C6",
    fontSize: 13,
    lineHeight: 19,
    marginTop: 9,
  },
  button: {
    minHeight: 48,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: STUDIO.accentBorder,
    backgroundColor: STUDIO.accent,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 12,
    paddingHorizontal: 12,
  },
  buttonText: {
    color: "#101010",
    fontSize: 14,
    fontWeight: "700",
    textAlign: "center",
  },
  disabled: { opacity: 0.4 },
});
