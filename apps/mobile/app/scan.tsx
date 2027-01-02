import { CameraView, useCameraPermissions } from "expo-camera";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Linking, View } from "react-native";
import { scanned } from "@/lib/links";
import { Screen, Waiting } from "@/lib/screen";
import { Button, Problem, Text } from "@/lib/ui";
/** Reads the QR code at a stall. Only our own codes do anything. */
export default function Scan() {
  const [ok, ask] = useCameraPermissions(), [error, setError] = useState(""), [on, setOn] = useState(false), found = useRef(false);
  // The camera runs only while this page is in front.
  useFocusEffect(useCallback(() => { found.current = false; setError(""); setOn(true); return () => setOn(false); }, []));
  const see = ({ data }: { data: string }) => { if (found.current) return; const to = scanned(data); if (!to) return setError("That isn’t a Cashvapas code. Look for “Scan before you pay”."); found.current = true; router.replace(to as any); };
  return <Screen title="Scan before you pay"><Text>Point your camera at the startup’s Cashvapas QR code. You’ll see today’s cashback and enter your bill. You can also scan a bill on the seller’s screen.</Text>
    {!ok ? <Waiting again={() => {}} /> : ok.granted ? on && <CameraView accessibilityLabel="Camera" style={{ width: "100%", aspectRatio: 1, borderRadius: 16, overflow: "hidden" }} facing="back" barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onBarcodeScanned={see} onMountError={() => setError("We couldn’t start the camera. Your phone’s own camera app can open the code too.")} />
      : <View style={{ gap: 12 }}><Text>We use the camera only to read the code. We don’t take or keep pictures.</Text>{ok.canAskAgain ? <Button title="Use the camera" onPress={() => ask().catch(() => setError("We couldn’t start the camera."))} /> : <><Text>The camera is off for Cashvapas. Turn it on in your phone’s settings.</Text><Button title="Open settings" onPress={() => Linking.openSettings()} /></>}</View>}
    <Problem>{error}</Problem><Button light title="Your orders" onPress={() => router.push("/orders")} /></Screen>;
}
