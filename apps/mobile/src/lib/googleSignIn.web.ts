/** Google sign-in is native only (iPhone and Android builds); the web preview shows no button. */
export function googleSignInAvailable(): boolean {
  return false;
}

export function GoogleButton(_props: { onPress: () => void; disabled?: boolean }) {
  return null;
}

export async function signInWithGoogle(): Promise<{ idToken: string } | null> {
  return null;
}
