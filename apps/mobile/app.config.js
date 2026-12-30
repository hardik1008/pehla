// app.json holds what never changes. The store identity comes from the build, so a sample one can't be published by mistake.
module.exports = ({ config }) => {
  const id = process.env.APP_ID, project = process.env.EXPO_PUBLIC_EAS_PROJECT_ID, store = process.env.EAS_BUILD_PROFILE === "production";
  if (store && (!id || id.startsWith("com.example") || !/^https:\/\//.test(process.env.EXPO_PUBLIC_API_URL ?? ""))) throw new Error("Set APP_ID (such as in.yourcompany.cashvapas) and EXPO_PUBLIC_API_URL (https) before a store build. See docs/APP-STORES.md");
  return { ...config, ios: { ...config.ios, ...(id && { bundleIdentifier: id }), infoPlist: { ITSAppUsesNonExemptEncryption: false } }, android: { ...config.android, ...(id && { package: id }) }, ...(project && { extra: { eas: { projectId: project } } }) };
};
