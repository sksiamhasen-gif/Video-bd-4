import {AlertTriangle, Coins, ExternalLink, Tv, X} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {formatSafeHttpUrl} from '../lib/media';
import {AppSettings, DEFAULT_DIRECT_AD_URL, DIRECT_AD_URLS, TaskItem} from '../types/app';

const AD_SESSION_KEY = 'videobd_active_ad_session_v2';
const TOTAL_ADS_REQUIRED = 3;
const SECONDS_PER_AD = 10;

interface SavedAdSession {
  taskId: string;
  openedAt: number | null;
  completedAds: number;
  currentAdElapsed: number;
}

export function readSavedAdSession(): SavedAdSession | null {
  try {
    const raw = window.localStorage.getItem(AD_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedAdSession>;
    if (typeof parsed.taskId !== 'string') {
      return null;
    }
    const openedAt =
      typeof parsed.openedAt === 'number' && Number.isFinite(parsed.openedAt)
        ? parsed.openedAt
        : null;
    const completedAds =
      typeof parsed.completedAds === 'number' && Number.isFinite(parsed.completedAds)
        ? Math.min(TOTAL_ADS_REQUIRED, Math.max(0, Math.floor(parsed.completedAds)))
        : 0;
    const currentAdElapsed =
      typeof parsed.currentAdElapsed === 'number' &&
      Number.isFinite(parsed.currentAdElapsed)
        ? Math.min(SECONDS_PER_AD, Math.max(0, Math.floor(parsed.currentAdElapsed)))
        : 0;
    return {
      taskId: parsed.taskId,
      openedAt,
      completedAds,
      currentAdElapsed,
    };
  } catch {
    return null;
  }
}

export function clearSavedAdSession(): void {
  try {
    window.localStorage.removeItem(AD_SESSION_KEY);
  } catch {
    // ignore storage errors
  }
}

function saveAdSession(session: SavedAdSession): void {
  try {
    window.localStorage.setItem(AD_SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore storage errors
  }
}

interface AdRewardModalProps {
  task: TaskItem | null;
  settings: AppSettings;
  onClose: () => void;
  onComplete: (task: TaskItem) => Promise<boolean>;
}

export function AdRewardModal({
  task,
  settings,
  onClose,
  onComplete,
}: AdRewardModalProps) {
  const [completedAds, setCompletedAds] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(SECONDS_PER_AD);
  const [unlocked, setUnlocked] = useState(false);
  const [warning, setWarning] = useState('');
  const [notice, setNotice] = useState('');
  const [waitingInAd, setWaitingInAd] = useState(false);
  const [claiming, setClaiming] = useState(false);

  const modalBackdropRef = useRef<HTMLDivElement | null>(null);
  const modalCardRef = useRef<HTMLDivElement | null>(null);
  const adOpenedAtRef = useRef<number | null>(null);
  const completedAdsRef = useRef(0);
  const currentAdElapsedRef = useRef(0);
  const leftSiteRef = useRef(false);
  const blurredAtRef = useRef<number | null>(null);

  // Reset or restore saved 3-ad session whenever a task opens or closes
  useEffect(() => {
    adOpenedAtRef.current = null;
    completedAdsRef.current = 0;
    currentAdElapsedRef.current = 0;
    leftSiteRef.current = false;
    blurredAtRef.current = null;
    setCompletedAds(0);
    setWaitingInAd(false);
    setWarning('');
    setNotice('');
    setUnlocked(false);
    if (!task) return;

    const saved = readSavedAdSession();
    if (saved && saved.taskId === task.id) {
      let done = saved.completedAds;
      let curElapsed = saved.currentAdElapsed;
      if (saved.openedAt !== null && done < TOTAL_ADS_REQUIRED) {
        const sessionElapsed = Math.max(
          0,
          Math.floor((Date.now() - saved.openedAt) / 1000),
        );
        if (curElapsed + sessionElapsed >= SECONDS_PER_AD) {
          done = Math.min(TOTAL_ADS_REQUIRED, done + 1);
          curElapsed = 0;
        } else {
          curElapsed = Math.min(SECONDS_PER_AD, curElapsed + sessionElapsed);
        }
      }

      completedAdsRef.current = done;
      currentAdElapsedRef.current = curElapsed;
      setCompletedAds(done);

      if (done >= TOTAL_ADS_REQUIRED) {
        clearSavedAdSession();
        setSecondsLeft(0);
        setUnlocked(true);
        setWarning('');
        setNotice('');
      } else if (saved.openedAt !== null && curElapsed < SECONDS_PER_AD) {
        // Keep the timer running continuously from the original click timestamp
        const remaining = Math.max(0, SECONDS_PER_AD - curElapsed);
        adOpenedAtRef.current = saved.openedAt;
        setSecondsLeft(remaining);
        setWaitingInAd(true);
        setUnlocked(false);
      } else {
        const remaining = Math.max(0, SECONDS_PER_AD - curElapsed);
        saveAdSession({
          taskId: task.id,
          openedAt: null,
          completedAds: done,
          currentAdElapsed: 0,
        });
        setSecondsLeft(remaining);
        setUnlocked(false);
        if (done > 0) {
          setNotice(
            `বিজ্ঞাপন ${done} সম্পন্ন হয়েছে! এখন বিজ্ঞাপন ${done + 1}-এ ক্লিক করে আরও ${SECONDS_PER_AD} সেকেন্ড দেখুন।`,
          );
        }
      }
      return;
    }

    setSecondsLeft(SECONDS_PER_AD);
  }, [task]);

  // Helper to complete the current 10s ad step
  const finishCurrentAdStep = (taskId: string) => {
    const nextDone = Math.min(TOTAL_ADS_REQUIRED, completedAdsRef.current + 1);
    adOpenedAtRef.current = null;
    completedAdsRef.current = nextDone;
    currentAdElapsedRef.current = 0;
    leftSiteRef.current = false;
    blurredAtRef.current = null;
    setCompletedAds(nextDone);
    setWaitingInAd(false);
    setWarning('');

    if (nextDone >= TOTAL_ADS_REQUIRED) {
      clearSavedAdSession();
      setSecondsLeft(0);
      setUnlocked(true);
      setNotice('');
    } else {
      saveAdSession({
        taskId,
        openedAt: null,
        completedAds: nextDone,
        currentAdElapsed: 0,
      });
      setSecondsLeft(SECONDS_PER_AD);
      setNotice(
        `বিজ্ঞাপন ${nextDone} সম্পন্ন হয়েছে! এখন বিজ্ঞাপন ${nextDone + 1}-এ ক্লিক করে আরও ${SECONDS_PER_AD} সেকেন্ড দেখুন।`,
      );
    }
  };

  // Countdown runs continuously once started by clicking an ad (even if user switches back or leaves)
  useEffect(() => {
    if (!task || unlocked || !waitingInAd) return;
    const tick = () => {
      if (!adOpenedAtRef.current) return;
      const sessionElapsed = Math.max(
        0,
        Math.floor((Date.now() - adOpenedAtRef.current) / 1000),
      );
      const totalCur = currentAdElapsedRef.current + sessionElapsed;
      const remaining = Math.max(0, SECONDS_PER_AD - totalCur);
      setSecondsLeft(remaining);
      if (remaining === 0) {
        finishCurrentAdStep(task.id);
      }
    };
    tick();
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
  }, [task, unlocked, waitingInAd]);

  // Detect instant ad click (capture phase), Monetag overlays, and background tab transitions
  useEffect(() => {
    if (!task || unlocked) return;

    const startTimerFromAd = () => {
      if (adOpenedAtRef.current !== null || completedAdsRef.current >= TOTAL_ADS_REQUIRED) {
        return;
      }
      const now = Date.now();
      adOpenedAtRef.current = now;
      leftSiteRef.current = false;
      blurredAtRef.current = null;
      saveAdSession({
        taskId: task.id,
        openedAt: now,
        completedAds: completedAdsRef.current,
        currentAdElapsed: currentAdElapsedRef.current,
      });
      setSecondsLeft(Math.max(0, SECONDS_PER_AD - currentAdElapsedRef.current));
      setWaitingInAd(true);
      setWarning('');
      setNotice('');
    };

    const onVisibilityChange = () => {
      if (document.hidden && adOpenedAtRef.current === null) {
        startTimerFromAd();
      } else if (!document.hidden && adOpenedAtRef.current !== null) {
        const sessionElapsed = Math.max(
          0,
          Math.floor((Date.now() - adOpenedAtRef.current) / 1000),
        );
        const totalCur = currentAdElapsedRef.current + sessionElapsed;
        if (totalCur >= SECONDS_PER_AD) {
          finishCurrentAdStep(task.id);
        } else {
          setSecondsLeft(Math.max(0, SECONDS_PER_AD - totalCur));
        }
      }
    };

    const onWindowFocus = () => {
      if (adOpenedAtRef.current === null) return;
      const sessionElapsed = Math.max(
        0,
        Math.floor((Date.now() - adOpenedAtRef.current) / 1000),
      );
      const totalCur = currentAdElapsedRef.current + sessionElapsed;
      if (totalCur >= SECONDS_PER_AD) {
        finishCurrentAdStep(task.id);
      } else {
        setSecondsLeft(Math.max(0, SECONDS_PER_AD - totalCur));
      }
    };

    const onGlobalAdInteraction = (e: Event) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const card = modalCardRef.current;
      if (card && card.contains(target)) {
        if (target.closest('a[data-ad-link="true"]')) {
          startTimerFromAd();
        }
        return;
      }
      if (target === modalBackdropRef.current || target === document.body) {
        return;
      }
      if (
        target.closest('a[href^="http"]') ||
        target.closest('iframe') ||
        target.closest('[data-zone]') ||
        !modalBackdropRef.current?.contains(target)
      ) {
        startTimerFromAd();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', onWindowFocus);
    document.addEventListener('pointerdown', onGlobalAdInteraction, true);
    document.addEventListener('click', onGlobalAdInteraction, true);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('focus', onWindowFocus);
      document.removeEventListener('pointerdown', onGlobalAdInteraction, true);
      document.removeEventListener('click', onGlobalAdInteraction, true);
    };
  }, [task, unlocked]);

  if (!task) return null;

  const slotId =
    task.type === 'rewarded'
      ? settings.rewardedAdSlotId
      : settings.interstitialAdSlotId;
  const rawAdUrl = formatSafeHttpUrl(task.adTagUrl || DEFAULT_DIRECT_AD_URL);
  const safeAdUrl =
    rawAdUrl === 'https://uplcm.com/4/12599473' ||
    rawAdUrl === 'https://uplcm.com/4/12609345'
      ? DEFAULT_DIRECT_AD_URL
      : rawAdUrl;
  const extraAdUrls = DIRECT_AD_URLS.filter((url) => url !== safeAdUrl);

  const handleClose = () => {
    clearSavedAdSession();
    onClose();
  };

  const handleAdLinkClick = () => {
    if (unlocked || adOpenedAtRef.current !== null || completedAdsRef.current >= TOTAL_ADS_REQUIRED) {
      return;
    }
    const now = Date.now();
    adOpenedAtRef.current = now;
    leftSiteRef.current = false;
    blurredAtRef.current = null;
    saveAdSession({
      taskId: task.id,
      openedAt: now,
      completedAds: completedAdsRef.current,
      currentAdElapsed: currentAdElapsedRef.current,
    });
    setSecondsLeft(Math.max(0, SECONDS_PER_AD - currentAdElapsedRef.current));
    setWaitingInAd(true);
    setWarning('');
    setNotice('');
  };

  const handleClaim = async () => {
    if (claiming || !unlocked || completedAds < TOTAL_ADS_REQUIRED) return;
    setClaiming(true);
    try {
      const ok = await onComplete(task);
      if (ok) {
        clearSavedAdSession();
        onClose();
      }
    } finally {
      setClaiming(false);
    }
  };

  const currentStep = Math.min(TOTAL_ADS_REQUIRED, completedAds + 1);

  return (
    <div
      ref={modalBackdropRef}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ad-modal-title"
    >
      <div
        ref={modalCardRef}
        className="w-full max-w-md rounded-2xl border border-[#3a4273] bg-[#13172e] p-5 text-center shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 id="ad-modal-title" className="text-base font-bold text-white">
            OnClick / Popunder Ad
          </h2>
          <button
            type="button"
            onClick={handleClose}
            aria-label="বন্ধ করুন"
            className="grid h-10 w-10 place-items-center rounded-xl border border-[#2c345d] bg-[#1a203e] text-[#cfd6ee] transition hover:bg-[#252c54]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* 3 Ads × 10 Seconds Progress Indicator */}
        <div className="mt-3.5 grid grid-cols-3 gap-2">
          {[1, 2, 3].map((step) => {
            const isDone = completedAds >= step;
            const isActive = !unlocked && currentStep === step;
            return (
              <div
                key={step}
                className={`rounded-xl border px-2 py-2 text-[11px] font-bold tabular-nums transition ${
                  isDone
                    ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                    : isActive
                      ? 'border-[#8b5cf6] bg-[#221c4d] text-[#facc15]'
                      : 'border-[#252c52] bg-[#0b0e20] text-[#7f8ab3]'
                }`}
              >
                {isDone ? `✓ বিজ্ঞাপন ${step}` : `বিজ্ঞাপন ${step} (${SECONDS_PER_AD} সে.)`}
              </div>
            );
          })}
        </div>

        <div className="my-4 flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#4d5691] bg-[#0b0e20] px-4 py-5">
          <Tv className="h-7 w-7 text-[#a78bfa]" />
          <p className="mt-2 text-sm font-bold text-white">{task.title}</p>
          <p className="mt-1 text-xs text-[#9ca6c8]">
            {slotId
              ? `${settings.adNetworkName || 'Monetag OnClick'} · Unit: ${slotId}`
              : `মোট ৩টি বিজ্ঞাপন × ${SECONDS_PER_AD} সেকেন্ড = ৩০ সেকেন্ড`}
          </p>
          {safeAdUrl && !unlocked && (
            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
              <a
                href={safeAdUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-ad-link="true"
                onPointerDownCapture={handleAdLinkClick}
                onMouseDownCapture={handleAdLinkClick}
                onClickCapture={handleAdLinkClick}
                onAuxClickCapture={handleAdLinkClick}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#4c3f99] bg-[#221c4d] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#2f2769]"
              >
                বিজ্ঞাপন {currentStep} ওপেন করুন ({SECONDS_PER_AD} সে.)
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
              {extraAdUrls.map((url, idx) => (
                <a
                  key={url}
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-ad-link="true"
                  onPointerDownCapture={handleAdLinkClick}
                  onMouseDownCapture={handleAdLinkClick}
                  onClickCapture={handleAdLinkClick}
                  onAuxClickCapture={handleAdLinkClick}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#3a4273] bg-[#171c3a] px-3 py-2 text-xs font-semibold text-[#e2e8ff] transition hover:bg-[#222952]"
                >
                  বিকল্প লিংক {idx + 2}
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              ))}
            </div>
          )}
        </div>

        <div
          className={`font-display text-4xl font-extrabold tabular-nums ${
            unlocked ? 'text-emerald-400' : 'text-[#facc15]'
          }`}
        >
          {unlocked ? '✓ 3/3' : secondsLeft}
        </div>
        <p className="mt-1 text-xs leading-relaxed text-[#9ca6c8]">
          {unlocked
            ? `৩টি বিজ্ঞাপন (৩০ সেকেন্ড) সম্পন্ন হয়েছে! নিচের বাটনে চাপ দিয়ে +${task.rewardPoints} পয়েন্ট নিন।`
            : waitingInAd
              ? `বিজ্ঞাপন ${currentStep}/3 চালু আছে — বাকি ${secondsLeft} সেকেন্ড চলবে...`
              : `বিজ্ঞাপন ${currentStep}/3 দেখতে উপরের বিজ্ঞাপন বাটনে ক্লিক করুন (${SECONDS_PER_AD} সেকেন্ড)।`}
        </p>

        {notice && !warning && (
          <div className="mt-3 rounded-xl border border-emerald-500/40 bg-[#102925] px-3 py-2 text-xs leading-relaxed text-emerald-200">
            {notice}
          </div>
        )}

        {warning && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/40 bg-[#2b1f10] px-3 py-2.5 text-left text-xs leading-relaxed text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <span>{warning}</span>
          </div>
        )}

        <div className="mt-5 flex gap-2.5">
          <button
            type="button"
            onClick={handleClose}
            className="min-h-[44px] flex-1 rounded-xl border border-[#303864] bg-[#1b2142] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#252d57]"
          >
            বন্ধ করুন
          </button>
          <button
            type="button"
            disabled={!unlocked || completedAds < TOTAL_ADS_REQUIRED || claiming}
            onClick={handleClaim}
            className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-bold text-white transition disabled:opacity-50 ${
              unlocked
                ? 'bg-emerald-600 hover:bg-emerald-500'
                : 'bg-gradient-to-r from-[#7c3aed] to-[#9333ea] hover:opacity-95'
            }`}
          >
            <Coins className="h-4 w-4 text-[#facc15]" />
            {claiming ? 'যোগ হচ্ছে...' : `+${task.rewardPoints} পয়েন্ট নিন`}
          </button>
        </div>
      </div>
    </div>
  );
}
