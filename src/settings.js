export const edge = "https://cinecorp.cz-santosf.workers.dev";
export const frontend = "https://cinecorpomp.vercel.app";
export const mediaOrigin = (origin) => (origin === frontend ? edge : origin);
export const allowedOrigin = (host, request) =>
  request === host || (host === edge && request === frontend);
export const avatars = [
  "Rolo",
  "Violeta",
  "Faísca",
  "Lumi",
  "Órbita",
  "Rubi",
  "Lua",
  "Jade",
  "Jazz",
];
export const validAvatar = (n) =>
  Number.isInteger(n) && n >= 0 && n < avatars.length;
export function portrait(n) {
  const classic = n < 4,
    index = classic ? n : n - 4,
    cols = classic ? 2 : 3;
  return {
    backgroundImage: classic ? "url(/elenco.png)" : "url(/estrelas.png)",
    backgroundSize: cols * 100 + "% 200%",
    backgroundPosition:
      ((index % cols) * 100) / (cols - 1) +
      "% " +
      Math.floor(index / cols) * 100 +
      "%",
  };
}
export const defaults = { quality: 1080, volume: 100, speed: 1 };
export const qualityName = (n) =>
  n === 2160 ? "4K · 2160p" : n ? n + "p" : "Original";
export const displayLevels = (height) => qualities.filter((n) => n <= height);
export const speeds = [0.5, 0.75, 1, 1.25, 1.5, 2];
export const qualities = [0, 2160, 1440, 1080, 720, 480, 360, 240, 160];
export function updateProfile(
  user,
  { avatar, name = user.name, preferences = user.preferences || defaults },
) {
  if (
    !validAvatar(avatar) ||
    typeof name !== "string" ||
    !name.trim() ||
    name.length > 32
  )
    return null;
  const { quality, volume, speed } = preferences || {};
  if (
    !qualities.includes(quality) ||
    !speeds.includes(speed) ||
    !Number.isInteger(volume) ||
    volume < 0 ||
    volume > 100
  )
    return null;
  return { name: name.trim(), avatar, preferences: { quality, volume, speed } };
}
