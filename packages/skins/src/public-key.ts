/**
 * Ed25519 public key that release skin packs are signed with (D92, #77 decision 6), base64 of the raw 32 bytes.
 * Its private half is the `SKIN_SIGNING_KEY` GitHub secret. The publish workflow refuses a live upload whose packs
 * do not verify with this key (`DRY_RUN` still builds and verifies with a throwaway key).
 */
export const SKIN_PUBLIC_KEY: string | null = 'glhJvOYQj+ItSXaVT3YfY5AukF1q3uXxaQhIeC4Kn48=';
