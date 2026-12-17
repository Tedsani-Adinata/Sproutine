const RESERVED_PUBLIC_SLUGS = new Set([
  "api",
  "habits",
  "collection",
  "stats",
  "settings",
  "share",
  "g",
  "garden",
  "admin",
  "login",
  "register",
  "health",
  "manifest",
  "sw",
]);

export function validatePublicSlug(raw: string): string | null {
  const normalized = raw.trim().toLowerCase();
  if (normalized.length < 3 || normalized.length > 32) {
    return "Public garden slug must be between 3 and 32 characters.";
  }
  if (
    normalized.startsWith("-") ||
    normalized.endsWith("-") ||
    normalized.includes("--") ||
    !/^[a-z0-9-]+$/.test(normalized)
  ) {
    return "Use only lowercase letters, numbers, and single hyphens.";
  }
  if (RESERVED_PUBLIC_SLUGS.has(normalized)) {
    return "That public garden slug is reserved. Please choose another.";
  }
  return null;
}
