// Injected by the pinned local simulator launcher. Never added to production UI.
const revision = process.env.EXPO_PUBLIC_DF_NATIVE_REVISION;
export const nativeUiRevision = __DEV__ && /^[a-f0-9]{40}$/.test(revision || "") ? revision : undefined;
