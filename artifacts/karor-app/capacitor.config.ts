import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId:   "com.karor.app",
  appName: "Karor Ki App",
  webDir:  "dist",

  server: {
    // In development, point to the Vite dev server so live-reload works.
    // Comment this out before producing a production APK / IPA.
    // url:             "http://192.168.x.x:20769",
    // cleartext:       true,
    androidScheme:   "https",
    allowNavigation: ["*.youtube.com", "*.googleapis.com", "*.supabase.co"],
  },

  android: {
    buildOptions: {
      keystorePath:         "release.keystore",
      keystoreAlias:        "karor",
      releaseType:          "AAB",
    },
  },

  ios: {
    // Replace with your Apple Team ID before first Xcode build
    // teamId: "XXXXXXXXXX",
    contentInset: "automatic",
    preferredContentMode: "mobile",
    scrollEnabled: true,
  },

  plugins: {
    SplashScreen: {
      launchShowDuration:    2000,
      launchAutoHide:        true,
      backgroundColor:       "#080415",
      androidSplashResourceName: "splash",
      showSpinner:           false,
    },

    StatusBar: {
      style:           "Dark",
      backgroundColor: "#080415",
      overlaysWebView: false,
    },

    // Keyboard
    Keyboard: {
      resize:           "body",
      resizeOnFullScreen: true,
    },
  },
};

export default config;
