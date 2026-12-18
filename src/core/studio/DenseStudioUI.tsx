import React from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { DF } from "../theme/colors";
import { studioViewport } from "./nativeLayout";

// V3 convergence rule: Story/Multi-person uses the same desifaces typography
// hierarchy and default app font as the established single-studio experience.
// Do not introduce a separate Story font family or oversized V3 hierarchy here.
export const STUDIO = {
  bg: DF.bg,
  surface: "#191919",
  surfaceSoft: "rgba(255,255,255,0.035)",
  raised: "#202020",
  text: "#F5F5F5",
  muted: "#A3A3A3",
  faint: "#969696",
  border: "#333333",
  accent: "#D4AF60",
  accentText: "#E9CC8A",
  accentFill: "rgba(212,175,96,0.10)",
  accentBorder: "rgba(212,175,96,0.48)",
  danger: "#FF7B86",
  success: "#43D17B",
};

export function useStudioViewport() {
  const { width, height, fontScale } = useWindowDimensions();
  return studioViewport(width, height, fontScale);
}

export function StudioHero({
  eyebrow,
  title,
  subtitle,
  right,
}: {
  eyebrow: string;
  title: string;
  subtitle?: string | null;
  right?: React.ReactNode;
}) {
  const { wide } = useStudioViewport();
  return (
    <View style={[styles.heroRow, !wide && styles.heroStack]}>
      <View style={[styles.heroText, !wide && styles.heroTextStack]}>
        <Text style={styles.eyebrow}>{eyebrow}</Text>
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
      {right ? <View style={[styles.heroRight, !wide && styles.heroRightStack]}>{right}</View> : null}
    </View>
  );
}

export function StoryWorkflowProgress({ active, canonicalStage, complete = false }: {
  active: "story" | "face" | "audio" | "fusion";
  canonicalStage?: string | null;
  complete?: boolean;
}) {
  const steps = [
    { key: "story", label: "Story" },
    { key: "face", label: "Faces" },
    { key: "audio", label: "Audio" },
    { key: "fusion", label: "Video" },
  ] as const;
  const canonicalIndex = complete ? steps.length : canonicalStage === "story_final"
    ? 3 : steps.findIndex(step => step.key === canonicalStage);
  return (
    <View style={styles.workflowRow} accessibilityRole="summary">
      {steps.map((step, index) => {
        const done = canonicalIndex > index;
        const current = step.key === active;
        return (
          <View key={step.key} style={styles.workflowStep}
            accessibilityLabel={step.label + (done ? ", completed" : current ? ", current screen" : ", pending")}>
            <View style={styles.workflowTrack}>
              {index > 0 ? <View style={[styles.workflowLine, done && styles.workflowLineDone]} /> : <View style={styles.workflowLineEmpty} />}
              <View style={[styles.workflowDot, (done || current) && styles.workflowDotActive]}>
                {done ? <Text style={styles.workflowCheck}>✓</Text> : current ? <View style={styles.workflowCurrentDot} /> : null}
              </View>
              {index < steps.length - 1 ? <View style={[styles.workflowLine, done && styles.workflowLineDone]} /> : <View style={styles.workflowLineEmpty} />}
            </View>
            <Text style={[styles.workflowLabel, current && styles.workflowLabelActive]}>{step.label}</Text>
          </View>
        );
      })}
    </View>
  );
}

export function Surface({
  children,
  style,
  accent,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  accent?: boolean;
}) {
  return (
    <View style={[styles.surface, accent && styles.surfaceAccent, style]}>
      {children}
    </View>
  );
}

export function StatusPill({
  value,
  tone = "neutral",
}: {
  value: string;
  tone?: "neutral" | "accent" | "success" | "danger";
}) {
  return (
    <View
      style={[
        styles.statusPill,
        tone === "accent" && styles.statusPillAccent,
        tone === "success" && styles.statusPillSuccess,
        tone === "danger" && styles.statusPillDanger,
      ]}
    >
      <Text
        style={[
          styles.statusText,
          tone === "accent" && styles.statusTextAccent,
          tone === "success" && styles.statusTextSuccess,
          tone === "danger" && styles.statusTextDanger,
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

export function CompactButton({
  label,
  onPress,
  disabled,
  tone = "secondary",
  fill = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  tone?: "primary" | "secondary" | "danger";
  fill?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        fill && styles.buttonFill,
        tone === "primary" && styles.buttonPrimary,
        tone === "danger" && styles.buttonDanger,
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
      ]}
    >
      <Text
        style={[
          styles.buttonText,
          tone === "primary" && styles.buttonTextPrimary,
          tone === "danger" && styles.buttonTextDanger,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function ProgressLine({
  current,
  total,
  label,
}: {
  current: number;
  total: number;
  label?: string;
}) {
  const progress = total > 0 ? Math.max(0, Math.min(100, (current / total) * 100)) : 0;
  return (
    <View style={styles.progressWrap}>
      <View style={styles.progressHead}>
        <Text style={styles.progressLabel}>{label || "Progress"}</Text>
        <Text style={styles.progressCount}>{current}/{total}</Text>
      </View>
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${progress}%` as any }]} />
      </View>
    </View>
  );
}

export function SectionLabel({ title, meta }: { title: string; meta?: string | null }) {
  return (
    <View style={styles.sectionRow}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {meta ? <Text style={styles.sectionMeta}>{meta}</Text> : null}
    </View>
  );
}

export function Divider() {
  return <View style={styles.divider} />;
}

export function humanState(value: unknown) {
  return String(value || "pending")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (match) => match.toUpperCase());
}

const styles = StyleSheet.create({
  heroRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 10,
    paddingHorizontal: 2,
  },
  heroStack: { flexDirection: "column", alignItems: "stretch" },
  heroText: { flex: 1, minWidth: 0, gap: 6 },
  heroTextStack: { flex: 0, width: "100%" },
  heroRightStack: { alignSelf: "stretch", minWidth: 0 },
  workflowRow: { flexDirection: "row", alignItems: "flex-start", marginVertical: 2, paddingVertical: 8 },
  workflowStep: { flex: 1, minWidth: 0, alignItems: "center", gap: 6 },
  workflowTrack: { flexDirection: "row", alignItems: "center", width: "100%" },
  workflowLine: { height: 1, flex: 1, backgroundColor: STUDIO.border },
  workflowLineEmpty: { flex: 1 },
  workflowLineDone: { backgroundColor: STUDIO.accent },
  workflowDot: { width: 26, height: 26, borderRadius: 13, borderWidth: 1, borderColor: STUDIO.border, backgroundColor: STUDIO.surface, alignItems: "center", justifyContent: "center" },
  workflowDotActive: { borderColor: STUDIO.accent, borderWidth: 2 },
  workflowCheck: { color: STUDIO.accentText, fontSize: 14, fontWeight: "700" },
  workflowCurrentDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: STUDIO.accent },
  workflowLabel: { color: STUDIO.muted, fontSize: 12, textAlign: "center", fontWeight: "500" },
  workflowLabelActive: { color: STUDIO.accentText, fontWeight: "700" },
  heroRight: { flexShrink: 0, alignSelf: "flex-start", minWidth: 110 },
  eyebrow: {
    color: STUDIO.accentText,
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "900",
    letterSpacing: 0.55,
  },
  title: {
    color: STUDIO.text,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: "700",
    letterSpacing: -0.15,
  },
  subtitle: {
    color: STUDIO.muted,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "500",
    maxWidth: 720,
  },
  surface: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: STUDIO.border,
    backgroundColor: STUDIO.surface,
    padding: 14,
  },
  surfaceAccent: {
    borderColor: STUDIO.accentBorder,
    backgroundColor: STUDIO.surface,
  },
  statusPill: {
    alignSelf: "flex-start",
    minHeight: 26,
    maxWidth: "100%",
    justifyContent: "center",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: STUDIO.border,
    backgroundColor: "rgba(255,255,255,0.035)",
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  statusPillAccent: { borderColor: STUDIO.accentBorder, backgroundColor: STUDIO.accentFill },
  statusPillSuccess: { borderColor: "rgba(67,209,123,0.35)", backgroundColor: "rgba(67,209,123,0.09)" },
  statusPillDanger: { borderColor: "rgba(255,123,134,0.32)", backgroundColor: "rgba(255,123,134,0.08)" },
  statusText: { color: "rgba(255,255,255,0.74)", fontSize: 10, lineHeight: 14, fontWeight: "900", textAlign: "center" },
  statusTextAccent: { color: STUDIO.accentText },
  statusTextSuccess: { color: "#A8F1C4" },
  statusTextDanger: { color: "#FFC0C6" },
  button: {
    minHeight: 48,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    backgroundColor: "rgba(255,255,255,0.035)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
    paddingVertical: 11,
  },
  buttonFill: { width: "100%" },
  buttonPrimary: { borderColor: STUDIO.accent, backgroundColor: STUDIO.accent },
  buttonDanger: { borderColor: "rgba(255,123,134,0.28)", backgroundColor: "rgba(255,123,134,0.07)" },
  buttonText: { color: "rgba(255,255,255,0.88)", fontSize: 14, lineHeight: 20, fontWeight: "700", textAlign: "center" },
  buttonTextPrimary: { color: "#101010" },
  buttonTextDanger: { color: "#FFC0C6" },
  disabled: { opacity: 0.42 },
  pressed: { opacity: 0.76, transform: [{ scale: 0.99 }] },
  progressWrap: { gap: 5, minWidth: 110 },
  progressHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  progressLabel: { color: STUDIO.muted, fontSize: 11, lineHeight: 15, fontWeight: "800" },
  progressCount: { color: STUDIO.accentText, fontSize: 11, lineHeight: 15, fontWeight: "900" },
  progressTrack: { height: 4, borderRadius: 99, backgroundColor: "rgba(255,255,255,0.08)", overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: 99, backgroundColor: STUDIO.accent },
  sectionRow: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", flexWrap: "wrap", gap: 8 },
  sectionTitle: { flexShrink: 1, color: STUDIO.text, fontSize: 17, lineHeight: 22, fontWeight: "700" },
  sectionMeta: { flexShrink: 1, color: STUDIO.muted, fontSize: 12, lineHeight: 17, fontWeight: "600", textAlign: "right" },
  divider: { height: 1, backgroundColor: "rgba(255,255,255,0.06)" },
});
