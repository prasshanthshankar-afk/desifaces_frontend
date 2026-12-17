import React from "react";
import { useLocalSearchParams } from "expo-router";
import { useIsFocused } from "@react-navigation/native";
import FaceStudioScreen from "../../features/face/FaceStudioScreen";
import AudioStudioScreen from "../../features/audio/AudioStudioScreen";
import FusionStudioScreen from "../../features/fusion/FusionStudioScreen";
import { creatorTab } from "../../core/studio/creatorNavigation";
import { useAssistantContextOverride } from "../../features/assistant/AssistantContext";

export default function CreatorStudioRoute() {
  const params = useLocalSearchParams<{tab?: string}>();
  const tab = creatorTab(params.tab);
  const focused = useIsFocused();
  useAssistantContextOverride(focused ? {screen: tab === "image" ? "face_studio" : tab === "voice" ? "audio_studio" : "fusion_studio"} : null);
  return tab === "voice" ? <AudioStudioScreen /> : tab === "video" ? <FusionStudioScreen /> : <FaceStudioScreen />;
}
