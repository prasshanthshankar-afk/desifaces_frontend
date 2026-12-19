
import type { ExpoConfig } from "expo/config";

/**
 * desifaces.ai production Expo configuration
 *
 * Release principles:
 * - iPhone-only for v1.0 (`supportsTablet: false`)
 * - production API endpoints are supplied through EAS environment variables
 * - iOS/Android build numbers are managed by EAS remote versioning
 * - no QA-only country, currency, localhost, simulator, or staging overrides
 */
const SPLASH_BG = "#020000";
const BRAND_LOGO = "./assets/brand/desifaces-logo-softblend.png";
const SPLASH_IMAGE = "./assets/brand/desifaces-logo-softblend.png";

const localDev = process.env.DF_NATIVE_VARIANT === "development";
if (localDev && process.env.EXPO_PUBLIC_DF_ENV !== "development") {
  throw new Error("Development native identity requires development endpoints.");
}

// A store-signed, standalone DEV build uses the existing App Store app identity.
const testFlightDev = process.env.DF_TESTFLIGHT_INTERNAL === "1";
let testFlightRevision: string | undefined;
if (testFlightDev) {
  if (localDev || process.env.EXPO_PUBLIC_DF_ENV !== "development") {
    throw new Error("DEV TestFlight requires development endpoints and the store app identity.");
  }
  const apiKeys = ["API", "AUTH", "CORE", "FACE", "AUDIO", "VIDEO", "FUSION", "DASHBOARD", "PRICING", "DIRECTOR", "ASSISTANT", "FUSION_EXTENSION"];
  for (const service of apiKeys) {
    const url = new URL(process.env["EXPO_PUBLIC_" + service + "_BASE_URL"] || "https://missing.invalid");
    if (url.origin !== "https://dev-api.desifaces.ai") throw new Error("Invalid DEV TestFlight endpoint: " + service);
  }
  const billingUrl = new URL(process.env.EXPO_PUBLIC_BILLING_RETURN_URL_BASE || "https://missing.invalid");
  if (billingUrl.origin !== "https://dev-app.desifaces.ai") throw new Error("Invalid DEV TestFlight billing return URL.");
  const revision = process.env.EAS_BUILD_GIT_COMMIT_HASH;
  if (revision && /^[a-f0-9]{40}$/.test(revision)) testFlightRevision = revision;
  if (process.env.EAS_BUILD === "true" && !testFlightRevision) {
    throw new Error("DEV TestFlight cloud build requires an exact Git revision.");
  }
}

const config: ExpoConfig = {
  name: localDev || testFlightDev ? "desifaces Dev" : "desifaces.ai",
  slug: "desifaces-mobile",
  scheme: localDev ? "desifaces-dev" : "desifaces",
  version: "2.1.0",
  orientation: "portrait",
  userInterfaceStyle: "automatic",
  icon: BRAND_LOGO,

  experiments: {
    typedRoutes: true,
  },

  plugins: [
    [
      "expo-dev-client",
      {
        launchMode: "launcher",
      },
    ],
    [
      "expo-splash-screen",
      {
        backgroundColor: SPLASH_BG,
        image: SPLASH_IMAGE,
        imageWidth: 180,
        resizeMode: "contain",
        dark: {
          backgroundColor: SPLASH_BG,
          image: SPLASH_IMAGE,
        },
        android: {
          backgroundColor: SPLASH_BG,
          image: SPLASH_IMAGE,
          imageWidth: 180,
          resizeMode: "contain",
        },
        ios: {
          backgroundColor: SPLASH_BG,
          image: SPLASH_IMAGE,
          imageWidth: 180,
          resizeMode: "contain",
        },
      },
    ],
    "expo-audio",
    "expo-iap",
    "expo-sharing",
    "expo-localization",
    "expo-secure-store",
    "expo-video",
    "expo-web-browser",
  ],

  ios: {
    bundleIdentifier: localDev ? "ai.desifaces.app.dev" : "ai.desifaces.app",
    supportsTablet: false,
    icon: BRAND_LOGO,
    config: {
      usesNonExemptEncryption: false,
    },
    infoPlist: {
      UIDesignRequiresCompatibility: true,
    },
  },

  android: {
    package: localDev ? "ai.desifaces.app.dev" : "ai.desifaces.app",
    adaptiveIcon: {
      foregroundImage: BRAND_LOGO,
      backgroundColor: SPLASH_BG,
    },
    permissions: [
      "android.permission.RECORD_AUDIO",
      "android.permission.MODIFY_AUDIO_SETTINGS",
      "android.permission.FOREGROUND_SERVICE",
      "android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK",
    ],
  },

  web: {
    bundler: "metro",
    output: "static",
    favicon: BRAND_LOGO,
  },

  extra: {
    ...(testFlightDev ? { DF_TESTFLIGHT_INTERNAL: true, NATIVE_UI_REVISION: testFlightRevision } : {}),
    DF_ENV: process.env.EXPO_PUBLIC_DF_ENV,
    CORE:
      process.env.EXPO_PUBLIC_CORE_BASE_URL ??
      process.env.EXPO_PUBLIC_CORE_URL,

    FACE:
      process.env.EXPO_PUBLIC_FACE_BASE_URL ??
      process.env.EXPO_PUBLIC_FACE_URL,

    AUDIO:
      process.env.EXPO_PUBLIC_AUDIO_BASE_URL ??
      process.env.EXPO_PUBLIC_AUDIO_URL,

    VIDEO:
      process.env.EXPO_PUBLIC_VIDEO_BASE_URL ??
      process.env.EXPO_PUBLIC_VIDEO_URL,

    DASH:
      process.env.EXPO_PUBLIC_DASHBOARD_BASE_URL ??
      process.env.EXPO_PUBLIC_DASH_URL,

    PRICING:
      process.env.EXPO_PUBLIC_PRICING_BASE_URL ??
      process.env.EXPO_PUBLIC_PRICING_URL,

    DIRECTOR:
      process.env.EXPO_PUBLIC_DIRECTOR_BASE_URL ??
      process.env.EXPO_PUBLIC_DIRECTOR_URL,

    ASSISTANT:
      process.env.EXPO_PUBLIC_ASSISTANT_BASE_URL ??
      process.env.EXPO_PUBLIC_ASSISTANT_URL,

    FUSION:
      process.env.EXPO_PUBLIC_FUSION_BASE_URL ??
      process.env.EXPO_PUBLIC_FUSION_URL,

    FUSION_EXTENSION:
      process.env.EXPO_PUBLIC_FUSION_EXTENSION_BASE_URL ??
      process.env.EXPO_PUBLIC_FUSION_EXTENSION_BASE,

    pricingBaseUrl: process.env.EXPO_PUBLIC_PRICING_BASE_URL,
    billingReturnUrlBase:
      process.env.EXPO_PUBLIC_BILLING_RETURN_URL_BASE,

    eas: {
      projectId: "7528bed0-9b75-42e4-a25a-bd088b6325af",
    },
  },
};

export default config;
