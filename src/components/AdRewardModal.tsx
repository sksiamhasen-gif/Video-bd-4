import {AlertTriangle, Coins, ExternalLink, Tv, X} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {formatSafeHttpUrl} from '../lib/media';
import {AppSettings, DEFAULT_DIRECT_AD_URL, DIRECT_AD_URLS, TaskItem} from '../types/app';

const AD_SESSION_KEY = 'videobd_active_ad_session_v1';

interface SavedAdSession {
  taskId: string;
  openedAt: number | null;
  accumulatedSeconds: number;
  requiredSeconds: number;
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
    const accumulatedSeconds =
      typeof parsed.accumulatedSeconds === 'number' &&
      Number.isFinite(parsed.accumulatedSeconds)
        ? Math.max(0, Math.floor(parsed.accumulatedSeconds))
        : 0;
    return {
      taskId: parsed.taskId,
      openedAt,
      accumulatedSeconds,
      requiredSeconds: Math.max(30, Number(parsed.requiredSeconds) || 30),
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
  const requiredSeconds = task ? Math.max(30, task.durationSeconds || 30) : 30;
  const [secondsLeft, setSecondsLeft] = useState(requiredSeconds);
  const [unlocked, setUnlocked] = useState(false);
  const [warning, setWarning] = useState('');
  const [waitingInAd, setWaitingInAd] = useState(false);
  const [claiming, setClaiming] = useState(false);

  const adOpenedAtRef = useRef<number | null>(null);
  const accumulatedSecondsRef = useRef(0);
  const leftSiteRef = useRef(false);
  const blurredAtRef = useRef<number | null>(null);

  // Reset or restore saved ad session whenever a task opens or closes
  useEffect(() => {
    adOpenedAtRef.current = null;
    accumulatedSecondsRef.current = 0;
    leftSiteRef.current = false;
    blurredAtRef.current = null;
    setWaitingInAd(false);
    setWarning('');
    setUnlocked(false);
    if (!task) return;

    const req = Math.max(30, task.durationSeconds || 30);
    const saved = readSavedAdSession();
    if (saved && saved.taskId === task.id) {
      const sessionElapsed =
        saved.openedAt !== null
          ? Math.max(0, Math.floor((Date.now() - saved.openedAt) / 1000))
          : 0;
      const totalElapsed = Math.min(req, saved.accumulatedSeconds + sessionElapsed);
      const remaining = Math.max(0, req - totalElapsed);
      if (remaining === 0) {
        clearSavedAdSession();
        accumulatedSecondsRef.current = req;
        setSecondsLeft(0);
        setUnlocked(true);
        setWarning('');
      } else {
        accumulatedSecondsRef.current = totalElapsed;
        saveAdSession({
          taskId: task.id,
          openedAt: null,
          accumulatedSeconds: totalElapsed,
          requiredSeconds: req,
        });
        setSecondsLeft(remaining);
        setUnlocked(false);
        if (totalElapsed > 0) {
          setWarning(
            `আপনি মোট ${totalElapsed} সেকেন্ড বিজ্ঞাপন দেখেছেন। বাকি ${remaining} সেকেন্ড পূর্ণ করতে আবার বিজ্ঞাপনে ক্লিক করুন।`,
          );
        }
      }
      return;
    }

    setSecondsLeft(req);
  }, [task]);

  // Countdown runs ONLY after the user clicks an ad link (waitingInAd === true)
  useEffect(() => {
    if (!task || unlocked || !waitingInAd) return;
    const tick = () => {
      if (!adOpenedAtRef.current) return;
      const sessionElapsed = Math.max(
        0,
        Math.floor((Date.now() - adOpenedAtRef.current) / 1000),
      );
      const totalElapsed = accumulatedSecondsRef.current + sessionElapsed;
      const remaining = Math.max(0, requiredSeconds - totalElapsed);
      setSecondsLeft(remaining);
      if (remaining === 0 && !document.hidden) {
        adOpenedAtRef.current = null;
        accumulatedSecondsRef.current = requiredSeconds;
        leftSiteRef.current = false;
        blurredAtRef.current = null;
        clearSavedAdSession();
        setWaitingInAd(false);
        setUnlocked(true);
        setWarning('');
      }
    };
    tick();
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
  }, [task, unlocked, waitingInAd, requiredSeconds]);

  // Detect leaving the website and returning from an opened ad link (resume from remaining seconds)
  useEffect(() => {
    if (!task || unlocked) return;

    const evaluateReturn = () => {
      if (adOpenedAtRef.current === null) return;
      const sessionElapsed = Math.max(
        0,
        Math.floor((Date.now() - adOpenedAtRef.current) / 1000),
      );
      const totalElapsed = Math.min(
        requiredSeconds,
        accumulatedSecondsRef.current + sessionElapsed,
      );
      const remaining = Math.max(0, requiredSeconds - totalElapsed);

      adOpenedAtRef.current = null;
      accumulatedSecondsRef.current = totalElapsed;
      leftSiteRef.current = false;
      blurredAtRef.current = null;
      setWaitingInAd(false);

      if (remaining === 0) {
        clearSavedAdSession();
        setSecondsLeft(0);
        setUnlocked(true);
        setWarning('');
      } else {
        saveAdSession({
          taskId: task.id,
          openedAt: null,
          accumulatedSeconds: totalElapsed,
          requiredSeconds,
        });
        setSecondsLeft(remaining);
        setUnlocked(false);
        setWarning(
          `আপনি মোট ${totalElapsed} সেকেন্ড বিজ্ঞাপন দেখেছেন। বাকি ${remaining} সেকেন্ড পূর্ণ করতে আবার বিজ্ঞাপনে ক্লিক করুন।`,
        );
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        if (adOpenedAtRef.current !== null) {
          leftSiteRef.current = true;
        }
      } else if (leftSiteRef.current && adOpenedAtRef.current !== null) {
        evaluateReturn();
      }
    };

    const onWindowBlur = () => {
      if (adOpenedAtRef.current !== null) {
        blurredAtRef.current = Date.now();
      }
    };

    const onWindowFocus = () => {
      if (adOpenedAtRef.current === null) return;
      // Ignore ultra-brief focus bounces caused by popup blockers or overlay scripts
      if (leftSiteRef.current) {
        evaluateReturn();
        return;
      }
      if (blurredAtRef.current !== null) {
        const awayMs = Date.now() - blurredAtRef.current;
        blurredAtRef.current = null;
        if (awayMs >= 1200) {
          evaluateReturn();
        }
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('focus', onWindowFocus);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('focus', onWindowFocus);
    };
  }, [task, unlocked, requiredSeconds]);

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
    if (unlocked) return;
    const now = Date.now();
    adOpenedAtRef.current = now;
    leftSiteRef.current = false;
    blurredAtRef.current = null;
    saveAdSession({
      taskId: task.id,
      openedAt: now,
      accumulatedSeconds: accumulatedSecondsRef.current,
      requiredSeconds,
    });
    setSecondsLeft(Math.max(0, requiredSeconds - accumulatedSecondsRef.current));
    setWaitingInAd(true);
    setWarning('');
  };

  const handleClaim = async () => {
    if (claiming || !unlocked || secondsLeft > 0) return;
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ad-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#3a4273] bg-[#13172e] p-5 text-center shadow-2xl">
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

        <div className="my-4 flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#4d5691] bg-[#0b0e20] px-4 py-6">
          <Tv className="h-8 w-8 text-[#a78bfa]" />
          <p className="mt-2.5 text-sm font-bold text-white">{task.title}</p>
          <p className="mt-1 text-xs text-[#9ca6c8]">
            {slotId
              ? `${settings.adNetworkName || 'Monetag OnClick'} · Unit: ${slotId}`
              : `${settings.adNetworkName || 'Monetag'} · OnClick / Popunder বিজ্ঞাপন`}
          </p>
          {safeAdUrl && (
            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
              <a
                href={safeAdUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleAdLinkClick}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#4c3f99] bg-[#221c4d] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#2f2769]"
              >
                OnClick বিজ্ঞাপন ওপেন করুন
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
              {extraAdUrls.map((url, idx) => (
                <a
                  key={url}
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleAdLinkClick}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#3a4273] bg-[#171c3a] px-3 py-2 text-xs font-semibold text-[#e2e8ff] transition hover:bg-[#222952]"
                >
                  বিজ্ঞাপন {idx + 2}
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
          {unlocked ? '✓ 0' : secondsLeft}
        </div>
        <p className="mt-1 text-xs leading-relaxed text-[#9ca6c8]">
          {unlocked
            ? `৩০ সেকেন্ড সম্পন্ন হয়েছে! নিচের বাটনে চাপ দিয়ে +${task.rewardPoints} পয়েন্ট নিন।`
            : waitingInAd
              ? `বিজ্ঞাপন পেজে বাকি ${secondsLeft} সেকেন্ড থাকুন, তারপর ফিরে আসুন।`
              : `টাইমার চালু করতে উপরের যেকোনো বিজ্ঞাপন লিংকে ক্লিক করুন।`}
        </p>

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
            disabled={!unlocked || secondsLeft > 0 || claiming}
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
