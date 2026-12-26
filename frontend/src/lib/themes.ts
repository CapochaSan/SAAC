export type BrandThemeId =
  | "crema-bosque"
  | "verde-salvia"
  | "tierra-arena"
  | "bosque-nocturno"
  | "mono-claro"
  | "mono-oscuro";

export interface BrandThemeOption {
  id: BrandThemeId;
  name: string;
  description: string;
  isDark: boolean;
  logoSrc: string;
  themeColor: string;
  swatches: [string, string, string];
}

export const BRAND_THEMES: BrandThemeOption[] = [
  {
    id: "crema-bosque",
    name: "Crema & Bosque",
    description: "Claro cálido con acentos verde bosque y terracota",
    isDark: false,
    logoSrc: "/brand/rdv-crema-bosque.webp",
    themeColor: "#FAF8F5",
    swatches: ["#FAF8F5", "#1F5E4B", "#C85A32"],
  },
  {
    id: "verde-salvia",
    name: "Verde Salvia",
    description: "Superficies claras con acentos verde pino y oliva",
    isDark: false,
    logoSrc: "/brand/rdv-verde-salvia.webp",
    themeColor: "#F2F6F3",
    swatches: ["#F2F6F3", "#2D6A4F", "#74A57F"],
  },
  {
    id: "tierra-arena",
    name: "Tierra & Arena",
    description: "Neutros cálidos con acentos marrón y arena",
    isDark: false,
    logoSrc: "/brand/rdv-tierra-arena.webp",
    themeColor: "#FBF6F0",
    swatches: ["#FBF6F0", "#7F4F24", "#C67D4B"],
  },
  {
    id: "bosque-nocturno",
    name: "Bosque Nocturno",
    description: "Fondo verde oscuro y carbón con texto crema",
    isDark: true,
    logoSrc: "/brand/rdv-bosque-nocturno.webp",
    themeColor: "#101B16",
    swatches: ["#101B16", "#3D8B6E", "#D97757"],
  },
  {
    id: "mono-claro",
    name: "Monocromático Claro",
    description: "Alto contraste limpio en blanco y tinta negra",
    isDark: false,
    logoSrc: "/brand/rdv-mono-oscuro.webp",
    themeColor: "#FFFFFF",
    swatches: ["#FFFFFF", "#18181B", "#71717A"],
  },
  {
    id: "mono-oscuro",
    name: "Monocromático Oscuro",
    description: "Alto contraste limpio sobre negro carbón",
    isDark: true,
    logoSrc: "/brand/rdv-mono-claro.webp",
    themeColor: "#111113",
    swatches: ["#111113", "#E4E4E7", "#71717A"],
  },
];

export const DEFAULT_BRAND_THEME_ID: BrandThemeId = "verde-salvia";

export function getBrandTheme(id?: string | null): BrandThemeOption {
  return (
    BRAND_THEMES.find((t) => t.id === id) ??
    BRAND_THEMES.find((t) => t.id === DEFAULT_BRAND_THEME_ID) ??
    BRAND_THEMES[0]
  );
}
