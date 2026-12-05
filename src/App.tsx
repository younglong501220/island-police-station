/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { SoundManager } from "./audio/SoundManager";
import {
  AchievementStore,
  SECRET_ACHIEVEMENTS,
  SecretAchievement,
  clearAchievements,
  loadAchievements,
  saveAchievements,
} from "./game/achievements";
import { HudSnapshot, IslandPoliceGame, UPGRADE_COSTS } from "./game/IslandPoliceGame";

interface ToastEntry {
  id: number;
  text: string;
}

interface AchievementToastEntry {
  uid: number;
  achievement: SecretAchievement;
}

const INITIAL_HUD: HudSnapshot = {
  crime: 32,
  money: 320,
  stars: 1,
  medals: 0,
  arrests: 0,
  solarLv: 0,
  detentionLv: 0,
  pierLv: 1,
  passiveIncome: 0,
  seaMode: "clear",
  timePhase: "day",
  isNightShift: false,
  stealthThreats: 0,
  sweepTimer: 0,
  sweepCooldown: 0,
  chasingBoats: 1,
  totalBoats: 1,
  heliMode: "idle",
  heliTimer: 0,
  heliCooldown: 0,
  emergencyBanner: null,
  ended: false,
  endOutcome: null,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const gameRef = useRef<IslandPoliceGame | null>(null);
  const soundRef = useRef<SoundManager | null>(null);
  const toastIdRef = useRef(0);
  const achToastIdRef = useRef(0);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [toasts, setToasts] = useState<ToastEntry[]>([]);
  const [achievementStore, setAchievementStore] = useState<AchievementStore>(() => loadAchievements());
  const [achievementToasts, setAchievementToasts] = useState<AchievementToastEntry[]>([]);
  const [achievementsModalOpen, setAchievementsModalOpen] = useState(false);

  const [muted, setMuted] = useState(false);
  const [mobileTab, setMobileTab] = useState<"tactical" | "build">("tactical");
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [sessionKey, setSessionKey] = useState(0);

  const pushToast = useCallback((text: string) => {
    const id = ++toastIdRef.current;
    setToasts((prev) => [...prev.slice(-2), { id, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3200);
  }, []);

  const handleAchievementUnlock = useCallback((achievementId: string) => {
    const def = SECRET_ACHIEVEMENTS.find((a) => a.id === achievementId);
    if (!def) return;

    setAchievementStore((prev) => {
      if (prev[achievementId]) return prev;
      const next: AchievementStore = {
        ...prev,
        [achievementId]: { unlockedAt: Date.now() },
      };
      saveAchievements(next);
      return next;
    });

    const uid = ++achToastIdRef.current;
    setAchievementToasts((prev) => [...prev.slice(-2), { uid, achievement: def }]);
    soundRef.current?.playUpgrade();
    window.setTimeout(() => {
      setAchievementToasts((prev) => prev.filter((item) => item.uid !== uid));
    }, 4200);
  }, []);

  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const sound = new SoundManager();
    soundRef.current = sound;

    const existingUnlocked = Object.keys(loadAchievements());
    const game = new IslandPoliceGame(
      container,
      sound,
      {
        onHudUpdate: (snapshot) => setHud(snapshot),
        onToast: pushToast,
        onAchievementUnlock: handleAchievementUnlock,
      },
      existingUnlocked
    );
    gameRef.current = game;

    const unlockOnce = () => {
      sound.unlock();
      if (game.getStormActive()) {
        sound.setStormMode(true);
      }
    };
    window.addEventListener("pointerdown", unlockOnce, { once: true });
    window.addEventListener("keydown", unlockOnce, { once: true });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        e.preventDefault();
        game.triggerFleetSweep();
      } else if (e.key === "h" || e.key === "H") {
        setDockCollapsed((prev) => !prev);
      } else if (e.key === "Escape") {
        setAchievementsModalOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("pointerdown", unlockOnce);
      window.removeEventListener("keydown", unlockOnce);
      window.removeEventListener("keydown", onKeyDown);
      game.dispose();
      sound.dispose();
      gameRef.current = null;
      soundRef.current = null;
    };
  }, [handleAchievementUnlock, pushToast, sessionKey]);

  const handleToggleSound = () => {
    const sound = soundRef.current;
    if (!sound) return;
    sound.unlock();
    const isMuted = sound.toggleMute();
    setMuted(isMuted);
  };

  const handleRestart = () => {
    setToasts([]);
    setHud(INITIAL_HUD);
    setMuted(false);
    setSessionKey((k) => k + 1);
  };

  const handleResetAchievements = () => {
    clearAchievements();
    setAchievementStore({});
  };

  const solarCost = hud.solarLv < 3 ? UPGRADE_COSTS.solar[hud.solarLv] : null;
  const detentionCost = hud.detentionLv < 3 ? UPGRADE_COSTS.detention[hud.detentionLv] : null;
  const pierCost = hud.pierLv < 3 ? UPGRADE_COSTS.pier[hud.pierLv - 1] : null;

  const seaBadge = (() => {
    switch (hud.seaMode) {
      case "boss":
        return { text: "母艦入侵", cls: "bg-[#c62828]" };
      case "typhoon":
        return { text: "颱風警報", cls: "bg-[#455a64]" };
      case "sweep":
        return { text: `大掃蕩 ${Math.ceil(hud.sweepTimer)}s`, cls: "bg-[#ef6c00]" };
      default:
        return { text: "晴朗巡邏", cls: "bg-[#0288d1]" };
    }
  })();

  const phaseBadge = (() => {
    switch (hud.timePhase) {
      case "dawn":
        return { label: "🌅 黎明", cls: "bg-[#fff3e0] text-[#e65100]" };
      case "dusk":
        return { label: "🌇 黃昏", cls: "bg-[#fbe9e7] text-[#bf360c]" };
      case "night":
        return { label: "🌙 夜班", cls: "bg-[#1a237e] text-[#ffd54f]" };
      default:
        return { label: "☀️ 日間", cls: "bg-[#e3f2fd] text-[#1565c0]" };
    }
  })();

  const heliStatusText =
    hud.heliMode === "active"
      ? `鎖定 ${Math.ceil(hud.heliTimer)}s`
      : hud.heliMode === "cooldown"
        ? `整備 ${Math.ceil(hud.heliCooldown)}s`
        : "待命";

  const unlockedCount = Object.keys(achievementStore).length;

  return (
    <div className="relative w-full h-full overflow-hidden">
      {/* Isolated Three.js Canvas Mount */}
      <div ref={canvasMountRef} className="fixed inset-0 w-full h-full touch-none z-[1]" />

      {/* 頂部警政儀表板 */}
      <header className="fixed top-2 left-2 right-2 md:top-2.5 md:left-2.5 md:right-2.5 z-10 flex flex-wrap items-center justify-between gap-1.5 md:gap-2 pointer-events-none">
        <div className="flex flex-wrap items-center gap-1.5 md:gap-2 pointer-events-auto">
          <div className="hidden md:flex items-center gap-1.5 rounded-2xl border-2 border-[#90caf9] bg-gradient-to-br from-[#1565c0] to-[#1e88e5] px-3 py-1.5 text-[13px] font-bold text-white shadow-[0_6px_20px_rgba(10,40,80,0.18)]">
            🚓 鬥陣派出所
          </div>

          <div
            className="flex items-center gap-1.5 rounded-xl md:rounded-2xl border-2 border-white bg-white/95 px-2.5 py-1 md:px-3 md:py-1.5 text-[11.5px] md:text-[13px] font-bold text-[#102a43] shadow-[0_6px_20px_rgba(10,40,80,0.18)]"
            title="達 100% 治安失控，降至 0% 榮獲模範局長"
          >
            <span>🚨 犯罪率</span>
            <span>{hud.crime}%</span>
            <div className="w-[46px] md:w-[72px] h-2 bg-[#dfe7ef] rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-[#43a047] via-[#fdd835] to-[#e53935] transition-all duration-300"
                style={{ width: `${hud.crime}%` }}
              />
            </div>
          </div>

          <div className="flex items-center gap-1.5 rounded-xl md:rounded-2xl border-2 border-white bg-white/95 px-2.5 py-1 md:px-3 md:py-1.5 text-[11.5px] md:text-[13px] font-bold text-[#102a43] shadow-[0_6px_20px_rgba(10,40,80,0.18)]">
            <span>💰 經費</span>
            <span>${hud.money}</span>
          </div>

          <div className="flex items-center gap-1.5 rounded-xl md:rounded-2xl border-2 border-white bg-white/95 px-2.5 py-1 md:px-3 md:py-1.5 text-[11.5px] md:text-[13px] font-bold text-[#102a43] shadow-[0_6px_20px_rgba(10,40,80,0.18)]">
            <span>⭐ 警局</span>
            <span>★{hud.stars}</span>
            <span>· 🏅</span>
            <span>{hud.medals}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 md:gap-2 pointer-events-auto">
          <div className="flex items-center gap-1.5 rounded-xl md:rounded-2xl border-2 border-white bg-white/95 px-2 py-1 md:px-2.5 md:py-1.5 text-[11.5px] md:text-[13px] font-bold text-[#102a43] shadow-[0_6px_20px_rgba(10,40,80,0.18)]">
            <span className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold ${phaseBadge.cls}`}>
              {phaseBadge.label}
            </span>
            {hud.stealthThreats > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10.5px] font-extrabold bg-[#263238] text-[#fff59d]">
                暗夜潛行 {hud.stealthThreats}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 rounded-xl md:rounded-2xl border-2 border-white bg-white/95 px-2.5 py-1 md:px-3 md:py-1.5 text-[11.5px] md:text-[13px] font-bold text-[#102a43] shadow-[0_6px_20px_rgba(10,40,80,0.18)]">
            <span>📡 海域</span>
            <span className={`px-2 py-0.5 rounded-full text-[11px] md:text-xs font-extrabold text-white ${seaBadge.cls}`}>
              {seaBadge.text}
            </span>
          </div>

          <div className="flex items-center gap-1.5 rounded-xl md:rounded-2xl border-2 border-white bg-white/95 px-2.5 py-1 md:px-3 md:py-1.5 text-[11.5px] md:text-[13px] font-bold text-[#102a43] shadow-[0_6px_20px_rgba(10,40,80,0.18)]">
            <span>🚤 警艇</span>
            <span>
              {hud.chasingBoats}/{hud.totalBoats}
            </span>
            <span>· 🚁</span>
            <span>{heliStatusText}</span>
          </div>

          <button
            type="button"
            onClick={() => setAchievementsModalOpen(true)}
            className="border-2 border-[#ffe082] rounded-[14px] px-2.5 py-1 md:px-3 md:py-1.5 font-extrabold text-[12px] md:text-[13px] cursor-pointer bg-[#fff8e1] text-[#b26a00] shadow-[0_6px_20px_rgba(10,40,80,0.18)] touch-manipulation transition-transform active:scale-95 hover:bg-[#ffecb3]"
          >
            🏆 成就 {unlockedCount}/{SECRET_ACHIEVEMENTS.length}
          </button>

          <button
            type="button"
            onClick={handleToggleSound}
            className={`border-2 border-white rounded-[14px] px-2.5 py-1 md:px-3 md:py-1.5 font-extrabold text-[12px] md:text-[13px] cursor-pointer shadow-[0_6px_20px_rgba(10,40,80,0.18)] touch-manipulation transition-transform active:scale-95 ${
              muted ? "bg-[#eceff1] text-[#607d8b]" : "bg-white/95 text-[#102a43]"
            }`}
          >
            {muted ? "🔇 音效：靜音" : "🔊 音效：開啟"}
          </button>
        </div>
      </header>

      {/* 非侵入式秘密成就解鎖通知（右上角金邊卡片） */}
      <div className="fixed top-[92px] md:top-[64px] right-2.5 z-[12] flex flex-col items-end gap-2 pointer-events-none max-w-[320px]">
        {achievementToasts.map((item) => (
          <div
            key={item.uid}
            className="flex items-center gap-2.5 rounded-2xl border-2 border-[#ffd54f] bg-[#102a43]/95 px-3.5 py-2.5 text-white shadow-[0_10px_28px_rgba(0,0,0,0.35)]"
          >
            <div className="text-2xl shrink-0">{item.achievement.icon}</div>
            <div className="min-w-0">
              <div className="text-[10.5px] font-extrabold tracking-wider text-[#ffd54f]">
                🏆 秘密成就解鎖！
              </div>
              <div className="text-[13px] font-black truncate">{item.achievement.title}</div>
              <div className="text-[11px] text-[#cfd8dc] leading-snug">{item.achievement.description}</div>
            </div>
          </div>
        ))}
      </div>

      {/* 緊急突發事件紅黃條紋橫幅 */}
      <div
        className={`fixed top-[86px] md:top-[64px] left-1/2 -translate-x-1/2 z-[11] max-w-[92vw] pointer-events-none transition-all duration-300 ${
          hud.emergencyBanner ? "opacity-100 translate-y-0" : "opacity-0 -translate-y-5"
        }`}
      >
        <div className="hazard-stripe-border p-1 rounded-[14px] shadow-[0_8px_24px_rgba(180,20,20,0.38)]">
          <div className="bg-[#19191ef0] text-white px-3 py-1.5 md:px-4 md:py-2 rounded-[10px] text-[12px] md:text-[14px] font-extrabold tracking-wide text-center md:whitespace-nowrap">
            {hud.emergencyBanner ?? ""}
          </div>
        </div>
      </div>

      {/* 警局即時無線電快報 */}
      <div className="fixed top-[128px] md:top-[112px] left-1/2 -translate-x-1/2 z-[9] flex flex-col items-center gap-1.5 pointer-events-none w-[90%] max-w-[460px]">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="toast-animate bg-[#102a43]/90 text-white px-3.5 py-1.5 rounded-full text-[12.5px] font-semibold border border-white/30 shadow-[0_4px_12px_rgba(0,0,0,0.22)] text-center"
          >
            {t.text}
          </div>
        ))}
      </div>

      {/* 底部控制區 (可收合設計，不遮擋海島視野) */}
      <footer
        className={`fixed bottom-2.5 left-2.5 right-2.5 z-10 flex flex-col items-center gap-1.5 pointer-events-none transition-transform duration-300 ${
          dockCollapsed ? "translate-y-[calc(100%-34px)]" : "translate-y-0"
        }`}
      >
        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={() => setDockCollapsed((v) => !v)}
            className="border-2 border-white rounded-full px-3.5 py-1 text-[12px] font-extrabold bg-white/95 text-[#1565c0] shadow-[0_6px_20px_rgba(10,40,80,0.18)] cursor-pointer hover:bg-[#e3f2fd]"
          >
            {dockCollapsed ? "▴ 展開執法面板 (H)" : "▾ 收合面板鑑賞海島 (H)"}
          </button>

          {!dockCollapsed && (
            <div className="flex md:hidden gap-2">
              <button
                type="button"
                onClick={() => setMobileTab("tactical")}
                className={`border-2 rounded-full px-3.5 py-1 text-[12.5px] font-extrabold shadow-[0_6px_20px_rgba(10,40,80,0.18)] cursor-pointer ${
                  mobileTab === "tactical"
                    ? "bg-[#1565c0] text-white border-[#90caf9]"
                    : "bg-white/95 text-[#102a43] border-white"
                }`}
              >
                🚨 戰術調度
              </button>
              <button
                type="button"
                onClick={() => setMobileTab("build")}
                className={`border-2 rounded-full px-3.5 py-1 text-[12.5px] font-extrabold shadow-[0_6px_20px_rgba(10,40,80,0.18)] cursor-pointer ${
                  mobileTab === "build"
                    ? "bg-[#1565c0] text-white border-[#90caf9]"
                    : "bg-white/95 text-[#102a43] border-white"
                }`}
              >
                🏗️ 警局擴建
              </button>
            </div>
          )}
        </div>

        <div className="w-full max-w-[1220px] grid grid-cols-1 md:grid-cols-[1.05fr_1fr] gap-2.5 pointer-events-none">
          {/* 左側：建築擴建 */}
          <section
            className={`${
              mobileTab === "build" ? "block" : "hidden md:block"
            } bg-white/95 border-2 border-white rounded-[15px] md:rounded-[18px] p-2 md:px-2.5 md:py-2 shadow-[0_6px_20px_rgba(10,40,80,0.18)] pointer-events-auto`}
          >
            <div className="text-[12px] font-extrabold text-[#1565c0] mb-1.5 flex justify-between items-center">
              <span>🏗️ 警局設施擴建（點擊建築立即生長）</span>
              <span>太陽能 +${hud.passiveIncome}/秒</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                disabled={solarCost === null || hud.money < solarCost}
                onClick={() => gameRef.current?.upgradeSolar()}
                className="rounded-xl p-1.5 bg-gradient-to-b from-white to-[#edf5ff] border-[1.5px] border-[#bbdefb] text-[#102a43] flex flex-col items-center justify-center gap-0.5 min-h-[48px] md:min-h-[54px] shadow-[0_2px_6px_rgba(21,101,192,0.1)] cursor-pointer hover:bg-[#e3f2fd] hover:-translate-y-0.5 active:scale-95 disabled:opacity-55 disabled:cursor-not-allowed disabled:grayscale-[0.4] transition-all"
              >
                <span className="text-[11.5px] md:text-[12px] font-extrabold leading-tight text-center">
                  ☀️ 屋頂太陽能 Lv.{hud.solarLv}
                </span>
                <span className="text-[10px] md:text-[10.5px] font-bold opacity-90">
                  {solarCost === null ? "已滿級 · +$16/s" : `$${solarCost} · 自動產經費`}
                </span>
              </button>

              <button
                type="button"
                disabled={detentionCost === null || hud.money < detentionCost}
                onClick={() => gameRef.current?.upgradeDetention()}
                className="rounded-xl p-1.5 bg-gradient-to-b from-white to-[#edf5ff] border-[1.5px] border-[#bbdefb] text-[#102a43] flex flex-col items-center justify-center gap-0.5 min-h-[48px] md:min-h-[54px] shadow-[0_2px_6px_rgba(21,101,192,0.1)] cursor-pointer hover:bg-[#e3f2fd] hover:-translate-y-0.5 active:scale-95 disabled:opacity-55 disabled:cursor-not-allowed disabled:grayscale-[0.4] transition-all"
              >
                <span className="text-[11.5px] md:text-[12px] font-extrabold leading-tight text-center">
                  🏢 海島拘留所 Lv.{hud.detentionLv}
                </span>
                <span className="text-[10px] md:text-[10.5px] font-bold opacity-90">
                  {detentionCost === null ? "已滿級 · 獎金2.5倍" : `$${detentionCost} · 獎金+抑犯罪`}
                </span>
              </button>

              <button
                type="button"
                disabled={pierCost === null || hud.money < pierCost}
                onClick={() => gameRef.current?.upgradePier()}
                className="rounded-xl p-1.5 bg-gradient-to-b from-white to-[#edf5ff] border-[1.5px] border-[#bbdefb] text-[#102a43] flex flex-col items-center justify-center gap-0.5 min-h-[48px] md:min-h-[54px] shadow-[0_2px_6px_rgba(21,101,192,0.1)] cursor-pointer hover:bg-[#e3f2fd] hover:-translate-y-0.5 active:scale-95 disabled:opacity-55 disabled:cursor-not-allowed disabled:grayscale-[0.4] transition-all"
              >
                <span className="text-[11.5px] md:text-[12px] font-extrabold leading-tight text-center">
                  ⚓ 深水警用碼頭 Lv.{hud.pierLv}
                </span>
                <span className="text-[10px] md:text-[10.5px] font-bold opacity-90">
                  {pierCost === null ? "已滿級 · 3艘警艇" : `$${pierCost} · 解鎖第${hud.pierLv + 1}艘艇`}
                </span>
              </button>
            </div>
          </section>

          {/* 右側：海空戰術調度 */}
          <section
            className={`${
              mobileTab === "tactical" ? "block" : "hidden md:block"
            } bg-white/95 border-2 border-white rounded-[15px] md:rounded-[18px] p-2 md:px-2.5 md:py-2 shadow-[0_6px_20px_rgba(10,40,80,0.18)] pointer-events-auto`}
          >
            <div className="text-[12px] font-extrabold text-[#1565c0] mb-1.5 flex justify-between items-center gap-2">
              <span className="truncate">
                {hud.isNightShift
                  ? "🌙 夜班執勤：直升機探照燈可揭露暗夜偷渡船"
                  : "🚨 海空戰術調度（點擊敵船或求助氣泡）"}
              </span>
              <span className="hidden sm:inline shrink-0">拖曳旋轉 · 滾輪/雙指縮放</span>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-1.5">
              <button
                type="button"
                disabled={hud.sweepCooldown > 0}
                onClick={() => gameRef.current?.triggerFleetSweep()}
                className="rounded-xl p-1.5 bg-gradient-to-br from-[#1976d2] to-[#0288d1] border-[1.5px] border-[#64b5f6] text-white flex flex-col items-center justify-center gap-0.5 min-h-[48px] md:min-h-[54px] shadow-[0_2px_6px_rgba(21,101,192,0.18)] cursor-pointer hover:brightness-105 hover:-translate-y-0.5 active:scale-95 disabled:opacity-55 disabled:cursor-not-allowed disabled:grayscale-[0.4] transition-all"
              >
                <span className="text-[11.5px] md:text-[12px] font-extrabold leading-tight text-center">
                  🚨 全艇出擊
                </span>
                <span className="text-[10px] md:text-[10.5px] font-bold opacity-90">
                  {hud.sweepCooldown > 0 ? `冷卻 ${Math.ceil(hud.sweepCooldown)}s` : "10秒全速爆閃"}
                </span>
              </button>

              <button
                type="button"
                disabled={hud.heliMode !== "idle"}
                onClick={() => gameRef.current?.callHelicopterSupport()}
                className="rounded-xl p-1.5 bg-gradient-to-br from-[#00897b] to-[#26a69a] border-[1.5px] border-[#80cbc4] text-white flex flex-col items-center justify-center gap-0.5 min-h-[48px] md:min-h-[54px] shadow-[0_2px_6px_rgba(0,137,123,0.18)] cursor-pointer hover:brightness-105 hover:-translate-y-0.5 active:scale-95 disabled:opacity-55 disabled:cursor-not-allowed disabled:grayscale-[0.4] transition-all"
              >
                <span className="text-[11.5px] md:text-[12px] font-extrabold leading-tight text-center">
                  🚁 呼叫直升機
                </span>
                <span className="text-[10px] md:text-[10.5px] font-bold opacity-90">
                  {hud.heliMode === "active"
                    ? "空中執勤中"
                    : hud.heliMode === "cooldown"
                      ? `冷卻 ${Math.ceil(hud.heliCooldown)}s`
                      : hud.isNightShift
                        ? "高空破隱·探照鎖定"
                        : "減速40%·加速救援"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => gameRef.current?.triggerTyphoonEvent()}
                className="rounded-xl p-1.5 bg-gradient-to-br from-[#455a64] to-[#607d8b] border-[1.5px] border-[#b0bec5] text-white flex flex-col items-center justify-center gap-0.5 min-h-[48px] md:min-h-[54px] shadow-[0_2px_6px_rgba(69,90,100,0.2)] cursor-pointer hover:brightness-105 hover:-translate-y-0.5 active:scale-95 transition-all"
              >
                <span className="text-[11.5px] md:text-[12px] font-extrabold leading-tight text-center">
                  🌀 颱風救援
                </span>
                <span className="text-[10px] md:text-[10.5px] font-bold opacity-90">觸發海上風浪</span>
              </button>

              <button
                type="button"
                onClick={() => gameRef.current?.triggerBossEvent()}
                className="rounded-xl p-1.5 bg-gradient-to-br from-[#c62828] to-[#e53935] border-[1.5px] border-[#ef9a9a] text-white flex flex-col items-center justify-center gap-0.5 min-h-[48px] md:min-h-[54px] shadow-[0_2px_6px_rgba(198,40,40,0.2)] cursor-pointer hover:brightness-105 hover:-translate-y-0.5 active:scale-95 transition-all"
              >
                <span className="text-[11.5px] md:text-[12px] font-extrabold leading-tight text-center">
                  🚢 走私母艦
                </span>
                <span className="text-[10px] md:text-[10.5px] font-bold opacity-90">Boss 合圍戰</span>
              </button>
            </div>
          </section>
        </div>
      </footer>

      {/* 秘密成就圖鑑彈窗 */}
      {achievementsModalOpen && (
        <div
          className="fixed inset-0 z-30 bg-[#0a1c30]/70 flex items-center justify-center p-4"
          onClick={() => setAchievementsModalOpen(false)}
        >
          <div
            className="bg-white rounded-3xl max-w-[520px] w-full max-h-[85vh] flex flex-col shadow-[0_20px_50px_rgba(0,0,0,0.35)] border-[3px] border-[#ffe082] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-gradient-to-r from-[#1565c0] to-[#1e88e5] text-white flex items-center justify-between">
              <div>
                <h2 className="text-[19px] font-black">🏆 海島警局秘密成就</h2>
                <p className="text-[12px] text-[#e3f2fd] font-semibold">
                  已解鎖 {unlockedCount} / {SECRET_ACHIEVEMENTS.length} 項（自動儲存於本機）
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAchievementsModalOpen(false)}
                className="rounded-xl px-3 py-1.5 text-[13px] font-extrabold bg-white/20 hover:bg-white/30 text-white cursor-pointer"
              >
                關閉
              </button>
            </div>

            <div className="p-4 overflow-y-auto flex flex-col gap-2.5">
              {SECRET_ACHIEVEMENTS.map((ach) => {
                const record = achievementStore[ach.id];
                const isUnlocked = Boolean(record);
                return (
                  <div
                    key={ach.id}
                    className={`rounded-2xl border-2 p-3 flex items-start gap-3 transition-colors ${
                      isUnlocked
                        ? "bg-[#fffdf5] border-[#ffd54f]"
                        : "bg-[#f4f7fa] border-[#dfe7ef]"
                    }`}
                  >
                    <div className="text-2xl leading-none pt-0.5 shrink-0">
                      {isUnlocked ? ach.icon : "🔒"}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[14px] font-black text-[#102a43]">
                          {isUnlocked ? ach.title : "秘密成就（尚未解鎖）"}
                        </span>
                        {isUnlocked && (
                          <span className="text-[10.5px] font-extrabold px-2 py-0.5 rounded-full bg-[#fff8e1] text-[#b26a00] border border-[#ffe082] shrink-0">
                            已達成
                          </span>
                        )}
                      </div>
                      <p className="text-[12px] text-[#486581] mt-1 leading-snug">
                        {isUnlocked ? ach.description : `提示：${ach.hint}`}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="px-5 py-3 bg-[#f8fafc] border-t border-[#e2e8f0] flex justify-between items-center">
              <span className="text-[11.5px] text-[#627d98] font-semibold">
                按 Esc 或點擊外部即可返回遊戲
              </span>
              {unlockedCount > 0 && (
                <button
                  type="button"
                  onClick={handleResetAchievements}
                  className="text-[12px] font-bold text-[#c62828] hover:underline cursor-pointer"
                >
                  清除成就紀錄
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 勝利 / 失敗結算彈窗 */}
      {hud.ended && (
        <div className="fixed inset-0 z-30 bg-[#0a1c30]/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-[420px] w-full px-5 py-6 text-center shadow-[0_20px_50px_rgba(0,0,0,0.35)] border-[3px] border-[#90caf9]">
            <div className="text-[52px] mb-2">{hud.endOutcome === "win" ? "🏆" : "🚨"}</div>
            <h2 className="text-[22px] font-black text-[#1565c0] mb-2">
              {hud.endOutcome === "win" ? "模範治安局長！" : "治安失控警報！"}
            </h2>
            <p className="text-[14px] text-[#486581] leading-relaxed mb-4">
              {hud.endOutcome === "win"
                ? `海島犯罪率已成功歸零！累計逮捕 ${hud.arrests} 名海上歹徒、獲頒 ${hud.medals} 枚治安模範獎章，全島居民歡欣鼓舞！`
                : "海島犯罪率已飆升至 100%，走私集團橫行海域！請重新整頓警局、加速擴建碼頭與海空執法力量！"}
            </p>
            <div className="flex gap-2.5 justify-center flex-wrap">
              {hud.endOutcome === "win" && (
                <button
                  type="button"
                  onClick={() => gameRef.current?.continueEndless()}
                  className="border-none rounded-[14px] px-5 py-2.5 text-[14px] font-extrabold cursor-pointer text-white bg-[#43a047] hover:brightness-105"
                >
                  繼續無盡執法
                </button>
              )}
              <button
                type="button"
                onClick={handleRestart}
                className="border-none rounded-[14px] px-5 py-2.5 text-[14px] font-extrabold cursor-pointer text-white bg-[#1565c0] hover:brightness-105"
              >
                重新整頓警局
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
