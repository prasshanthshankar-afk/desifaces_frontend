import Constants from "expo-constants";

// Debug simulator: injected by the pinned local launcher.
// Signed DEV TestFlight: injected from the EAS cloud build's actual Git revision.
const extra = Constants.expoConfig?.extra;
const testFlightRevision = extra?.DF_ENV === "development" && extra?.DF_TESTFLIGHT_INTERNAL === true
  ? extra.NATIVE_UI_REVISION
  : undefined;
const revision = testFlightRevision ?? (__DEV__ ? process.env.EXPO_PUBLIC_DF_NATIVE_REVISION : undefined);
export const nativeUiRevision = typeof revision === "string" && /^[a-f0-9]{40}$/.test(revision) ? revision : undefined;
