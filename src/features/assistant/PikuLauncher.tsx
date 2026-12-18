import React from "react";
import { Pressable, StyleSheet } from "react-native";
import { useFocusEffect } from "@react-navigation/native";

import { useAssistantContext } from "./AssistantContext";
import { PikuMark } from "./PikuMark";

/** A real in-layout launcher, never an overlay over Studio controls. */
export default function PikuLauncher() {
  const { openAssistant, registerLauncher } = useAssistantContext();
  useFocusEffect(registerLauncher);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Open Piku" onPress={openAssistant} style={styles.button}>
      <PikuMark size={30} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
});
