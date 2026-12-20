export const aiMovies = new Set([
  "eb614be8d74b", // Portal Secreto
  "9f3458f2c302", // Sapatilhas Mágicas
  "589d83a21656", // A Princesa e a Pop Star
  "f860acc3d2b6", // Butterfly
]);
export function detailPlan(
  width,
  height,
  limit,
  mode,
  movieId,
  fallback = false,
) {
  if (!width || !height) return null;
  const capped = limit > 0 && height > limit;
  const low = width < 1280 && height < 720;
  if (!capped && mode === "ai" && !fallback) {
    const cap = Math.min(limit || 1080, 1080);
    const scale =
      height < cap ? Math.min(1920 / width, cap / height) : 1;
    if (scale >= 1)
      return {
        width: 2 * Math.round((width * scale) / 2),
        height: 2 * Math.round((height * scale) / 2),
        ai: true,
      };
  }
  if (!capped && mode === "upscale1080") {
    const cap = Math.min(limit || 1080, 1080);
    const scale = height < cap ? Math.min(1920 / width, cap / height) : 1;
    return {
      width: 2 * Math.round((width * scale) / 2),
      height: 2 * Math.round((height * scale) / 2),
      strength: height < cap ? 0.72 : 0.55,
      upscaled: height < cap,
    };
  }
  if (!capped && low && aiMovies.has(movieId) && mode === "auto" && !fallback) {
    const scale = Math.min(
      1920 / width,
      Math.min(limit || 1080, 1080) / height,
    );
    if (scale >= 1.5)
      return {
        width: 2 * Math.round((width * scale) / 2),
        height: 2 * Math.round((height * scale) / 2),
        ai: true,
      };
  }
  const light = mode === "light" || (mode === "auto" && low);
  const strength = light ? 0.55 : mode === "strong" ? 1 : 0;
  if (capped)
    return {
      width: Math.round((width * limit) / height),
      height: limit,
      strength: 0,
    };
  if (!strength) return null;
  const scale = low
    ? Math.min(2, 1920 / width, Math.min(limit || 1080, 1080) / height)
    : 1;
  return {
    width: Math.round(width * scale),
    height: Math.round(height * scale),
    strength,
  };
}
