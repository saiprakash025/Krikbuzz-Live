export const DEMO_PUBLIC_ID = "demo";

export function toPublicMatchId(match) {
  return match.publicId || String(match._id);
}
