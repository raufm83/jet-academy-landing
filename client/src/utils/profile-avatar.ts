/** Avatar paths in older author profiles can be filenames or profile/... paths. */
export function profileAvatarSrc(avatar: string | null | undefined): string | null {
  if (!avatar || !avatar.trim()) return null;
  const value = avatar.trim();
  if (/^https?:\/\//i.test(value)) return value;
  const path = value.replace(/^\/+/, "");
  const file = path.includes("/") ? path : `profile/${path}`;
  const cdn = (process.env.NEXT_PUBLIC_CDN_URL || "").replace(/\/+$/, "");
  if (cdn) return `${cdn}/${file}`;
  const apiBase = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/api\/?$/, "").replace(/\/+$/, "");
  return `${apiBase}/uploads/${file}`;
}
