import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

type AssistantContextOverride = {
  screen?: string;
  storyId?: string;
  sceneId?: string;
  participantId?: string;
  experience?: "shared_scene" | "separate_faces";
};

type AssistantContextValue = {
  override: AssistantContextOverride | null;
  setOverride: (value: AssistantContextOverride | null) => void;
  open: boolean;
  openAssistant: () => void;
  closeAssistant: () => void;
  launcherCount: number;
  registerLauncher: () => () => void;
};

const Context = createContext<AssistantContextValue | null>(null);

export function AssistantContextProvider({ children }: { children: React.ReactNode }) {
  const [override, setOverride] = useState<AssistantContextOverride | null>(null);
  const [open, setOpen] = useState(false);
  const [launcherCount, setLauncherCount] = useState(0);
  const openAssistant = useCallback(() => setOpen(true), []);
  const closeAssistant = useCallback(() => setOpen(false), []);
  const registerLauncher = useCallback(() => {
    setLauncherCount(count => count + 1);
    return () => setLauncherCount(count => Math.max(0, count - 1));
  }, []);
  const value = useMemo(() => ({ override, setOverride, open, openAssistant, closeAssistant, launcherCount, registerLauncher }), [override, open, openAssistant, closeAssistant, launcherCount, registerLauncher]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useAssistantContext() {
  const value = useContext(Context);
  if (!value) throw new Error("useAssistantContext must be used within AssistantContextProvider");
  return value;
}

export function useAssistantContextOverride(value: AssistantContextOverride | null) {
  const { setOverride } = useAssistantContext();
  const screen = value?.screen;
  const storyId = value?.storyId;
  const sceneId = value?.sceneId;
  const participantId = value?.participantId;
  const experience = value?.experience;
  const enabled = Boolean(value);

  useEffect(() => {
    if (!enabled) {
      setOverride(null);
      return;
    }
    setOverride({ screen, storyId, sceneId, participantId, experience });
    return () => setOverride(null);
  }, [enabled, experience, participantId, sceneId, screen, setOverride, storyId]);
}
