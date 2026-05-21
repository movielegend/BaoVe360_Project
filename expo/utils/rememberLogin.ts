import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY_ENABLED = "@remember_login_enabled";
const KEY_PHONE = "@remember_login_phone";
const KEY_PASSWORD = "@remember_login_password";

export async function loadRememberedLogin(): Promise<{
  enabled: boolean;
  phone: string;
  password: string;
}> {
  try {
    const [enabled, phone, password] = await Promise.all([
      AsyncStorage.getItem(KEY_ENABLED),
      AsyncStorage.getItem(KEY_PHONE),
      AsyncStorage.getItem(KEY_PASSWORD),
    ]);
    return {
      enabled: enabled === "1",
      phone: phone || "",
      password: password || "",
    };
  } catch {
    return { enabled: false, phone: "", password: "" };
  }
}

export async function saveRememberedLogin(
  enabled: boolean,
  phone: string,
  password: string
): Promise<void> {
  if (!enabled) {
    await Promise.all([
      AsyncStorage.removeItem(KEY_ENABLED),
      AsyncStorage.removeItem(KEY_PHONE),
      AsyncStorage.removeItem(KEY_PASSWORD),
    ]);
    return;
  }
  await Promise.all([
    AsyncStorage.setItem(KEY_ENABLED, "1"),
    AsyncStorage.setItem(KEY_PHONE, phone.trim()),
    AsyncStorage.setItem(KEY_PASSWORD, password),
  ]);
}
