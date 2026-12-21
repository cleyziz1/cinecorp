export const edge = "https://cinecorp.cz-santosf.workers.dev";
export const frontend = "https://cinepomp.vercel.app";
export const frontends = [
  "https://cinepomp.vercel.app",
  "https://cinecorpomp.vercel.app",
];
export const mediaOrigin = (origin) =>
  frontends.includes(origin) ? edge : origin;
export const allowedOrigin = (host, request) =>
  request === host || (host === edge && frontends.includes(request));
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
  "Pipoca",
  "Nuvem",
  "Vento",
  "Coruja",
  "Byte",
  "Shiba",
  "Coral",
  "Sora",
  "Sombra",
  "Neon",
  "Café",
  "Bento",
  "Tuco",
];
export const validAvatar = (n) =>
  Number.isInteger(n) && n >= 0 && n < avatars.length;
export function portrait(n) {
  if (n < 4) {
    return {
      backgroundImage: "url(/elenco.png)",
      backgroundSize: "200% 200%",
      backgroundPosition: (n % 2) * 100 + "% " + Math.floor(n / 2) * 100 + "%",
    };
  }
  const sheet =
    n < 10 ? "/estrelas.png" : n < 16 ? "/galeria.jpg" : "/artes.jpg";
  const index = n < 10 ? n - 4 : n < 16 ? n - 10 : n - 16;
  return {
    backgroundImage: `url(${sheet})`,
    backgroundSize: "300% 200%",
    backgroundPosition:
      ((index % 3) * 100) / 2 + "% " + Math.floor(index / 3) * 100 + "%",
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
