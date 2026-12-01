import { Shuffle } from 'lucide-react';
import { ActiveTab } from '../types/scheduler';

interface TopBarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onRegenerate: () => void;
  isDisabled: boolean;
}

const NAV_ITEMS: Array<{ id: ActiveTab; label: string }> = [
  { id: 'schedule', label: '賽程總覽' },
  { id: 'records', label: '隊友與對手紀錄' },
  { id: 'matrix', label: '交手矩陣' },
  { id: 'roster', label: '名單管理' },
  { id: 'history', label: '歷史紀錄' },
];

export function TopBar({
  activeTab,
  onSelectTab,
  onRegenerate,
  isDisabled,
}: TopBarProps) {
  return (
    <header className="no-print sticky top-0 z-30 bg-gradient-to-r from-[#00167A] via-ch-navy to-[#0024A6] border-b border-white/15 shadow-[0_2px_10px_rgba(0,22,122,0.22)]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 sm:h-[72px] flex items-center justify-between gap-6">
        {/* Zone 1: Enlarged club emblem on the left + brand title shifted cleanly to the right */}
        <button
          type="button"
          onClick={() => onSelectTab('schedule')}
          className="group relative flex items-center gap-2.5 sm:gap-3.5 py-1 pr-2 -ml-1 text-left whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ch-gold rounded-lg"
        >
          {/* Enlarged & beautified Chian-Hsiang shield emblem */}
          <span
            aria-hidden="true"
            className="relative flex items-center justify-center shrink-0 w-[84px] h-[56px] sm:w-[100px] sm:h-[66px] transition-transform duration-200 group-hover:scale-[1.04]"
          >
            {/* Subtle luminous gold-cobalt backdrop aura */}
            <span className="pointer-events-none absolute -inset-1.5 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(248,201,42,0.28)_0%,rgba(66,133,244,0.22)_48%,transparent_74%)] blur-[2px]" />
            {/* Precision-cropped shield crest with smooth feathered edges */}
            <span className="relative block w-full h-full overflow-hidden drop-shadow-[0_2px_8px_rgba(0,10,48,0.72)] [mask-image:radial-gradient(ellipse_84%_88%_at_50%_50%,black_64%,transparent_100%)]">
              <img
                src="/assets/aistudio/image_430413e2.png"
                alt=""
                referrerPolicy="no-referrer"
                className="absolute -top-[37px] -left-[9px] h-[162px] sm:-top-[44px] sm:-left-[10px] sm:h-[192px] w-auto max-w-none select-none brightness-[1.05] contrast-[1.08] saturate-[1.12]"
              />
            </span>
          </span>

          {/* Subtle golden vertical hairline separating emblem and typography */}
          <span
            aria-hidden="true"
            className="hidden sm:block w-px h-8 bg-gradient-to-b from-transparent via-ch-gold/55 to-transparent shrink-0"
          />

          {/* Brand typography shifted right, completely clear of the mark */}
          <span className="flex flex-col justify-center leading-tight">
            <span className="font-display text-base sm:text-[19px] font-bold tracking-tight text-white drop-shadow-[0_1px_2px_rgba(0,12,64,0.55)]">
              小高 千翔羽球團
            </span>
            <span className="text-[10.5px] sm:text-[11px] font-medium text-[#C8DAFA] tracking-[0.04em] mt-0.5">
              Design by M.C.Tsai
            </span>
          </span>
        </button>

        {/* Zone 2: Clean single-line text navigation links */}
        <nav
          aria-label="主導覽"
          className="hidden md:flex items-center self-stretch gap-6 text-sm font-medium"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`relative h-full flex items-center transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ch-gold ${
                  isActive
                    ? 'text-ch-gold font-semibold'
                    : 'text-[#C8D8FA] hover:text-white'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-ch-gold"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single primary CTA button */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onRegenerate}
            disabled={isDisabled}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-ch-navy-deep bg-ch-gold hover:bg-ch-gold-hover disabled:bg-white/20 disabled:text-white/50 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-ch-navy"
          >
            <Shuffle className="w-3.5 h-3.5" aria-hidden="true" />
            <span>重新排程</span>
          </button>
        </div>
      </div>

      {/* Mobile tab strip */}
      <nav
        aria-label="行動導覽"
        className="flex md:hidden items-center overflow-x-auto border-t border-white/15 bg-ch-navy-deep/50 px-4 gap-5 text-xs font-medium"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative py-2.5 whitespace-nowrap shrink-0 transition-colors ${
                isActive ? 'text-ch-gold font-semibold' : 'text-[#C8D8FA]'
              }`}
            >
              {item.label}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 left-0 right-0 h-0.5 bg-ch-gold"
                />
              )}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
