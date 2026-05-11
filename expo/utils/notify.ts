import { Platform } from "react-native";
import * as Haptics from "expo-haptics";
import { createAudioPlayer } from "expo-audio";

const SOUND_URL = "https://actions.google.com/sounds/v1/alarms/beep_short.ogg";

let cachedPlayer: ReturnType<typeof createAudioPlayer> | null = null;

function getPlayer() {
  if (cachedPlayer) return cachedPlayer;
  try {
    cachedPlayer = createAudioPlayer({ uri: SOUND_URL });
  } catch (e) {
    console.log("audio init failed", e);
    cachedPlayer = null;
  }
  return cachedPlayer;
}

/**
 * Play a short notification sound + haptic. Best-effort; never throws.
 */
export async function notify({ title, message }: { title?: string; message?: string }): Promise<void> {
  try {
    if (Platform.OS !== "web") {
      try {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch {}
    }
    if (Platform.OS === "web") {
      try {
        const ctx = new (window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = "sine";
        o.frequency.value = 880;
        o.connect(g);
        g.connect(ctx.destination);
        g.gain.setValueAtTime(0.0001, ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.4);
        o.start();
        o.stop(ctx.currentTime + 0.42);
      } catch {}
    } else {
      try {
        const p = getPlayer();
        if (p) {
          try {
            p.seekTo(0);
          } catch {}
          p.play();
        }
      } catch {}
    }
  } catch (e) {
    console.log("notify failed", e, title, message);
  }
}

export async function alertHaptic(): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
  } catch {}
}
