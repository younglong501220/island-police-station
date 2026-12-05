export interface SecretAchievement {
  id: string;
  title: string;
  description: string;
  hint: string;
  icon: string;
}

export interface AchievementRecord {
  unlockedAt: number;
}

export type AchievementStore = Record<string, AchievementRecord>;

const STORAGE_KEY = "island_police_secret_achievements_v1";

export const SECRET_ACHIEVEMENTS: SecretAchievement[] = [
  {
    id: "first_arrest",
    title: "菜鳥開胡",
    description: "成功逮捕並押解第一艘走私快艇回港結案。",
    hint: "海上似乎有不法分子正在試探海巡防線...",
    icon: "🚓",
  },
  {
    id: "night_owl_spotter",
    title: "暗夜探照眼",
    description: "在夜班執勤期間，出動直升機探照燈揭露隱匿的暗夜偷渡船。",
    hint: "夜晚的海面暗藏鬼祟身影，只有來自高空的強光能看穿...",
    icon: "🔦",
  },
  {
    id: "typhoon_hero",
    title: "風雨無阻",
    description: "在颱風警報與巨浪暴雨中成功救援遇難漁船。",
    hint: "狂風暴雨來襲時，海上有漁船急需救援...",
    icon: "🛟",
  },
  {
    id: "mothership_slayer",
    title: "海上重砲手",
    description: "成功瓦解重裝走私母艦護盾並押解扣押回港。",
    hint: "傳聞有一艘巨型走私鋼鐵母艦正虎視眈眈...",
    icon: "🚢",
  },
  {
    id: "community_star",
    title: "里長伯的好夥伴",
    description: "派遣員警協助島上居民解決 3 次日常求助事件。",
    hint: "除了海上執法，島上鄉親偶爾也需要員警跑腿幫忙...",
    icon: "🌟",
  },
  {
    id: "max_station",
    title: "模範五星派出所",
    description: "將屋頂太陽能、海島拘留所與深水碼頭全數升級至滿級。",
    hint: "把警局的硬體設施建設到極致吧...",
    icon: "🏛️",
  },
  {
    id: "fleet_commander",
    title: "海島大艦隊",
    description: "在「全艇出擊」大掃蕩期間成功逮捕或救援船隻。",
    hint: "在全員加速爆閃出擊的黃金 10 秒內建功...",
    icon: "⚡",
  },
  {
    id: "peace_keeper",
    title: "零犯罪神話",
    description: "將海島犯罪率成功降至 0%，獲頒模範治安局長殊榮。",
    hint: "持續壓制犯罪率直到整座海島徹底太平...",
    icon: "🏆",
  },
];

export function loadAchievements(): AchievementStore {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as AchievementStore;
    }
    return {};
  } catch {
    return {};
  }
}

export function saveAchievements(store: AchievementStore): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore storage quota/privacy errors
  }
}

export function clearAchievements(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}
