import {AlertTriangle, Coins, ExternalLink, Tv, X} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import {formatSafeHttpUrl} from '../lib/media';
import {AppSettings, DEFAULT_DIRECT_AD_URL, DIRECT_AD_URLS, TaskItem} from '../types/app';

interface AdRewardModalProps {
  task: TaskItem | null;
  settings: AppSettings;
  onClose: () => void;
  onComplete: (task: TaskItem) => Promise<void>;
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
  const leftSiteRef = useRef(false);

  // Reset state whenever a task opens or closes
  useEffect(() => {
    adOpenedAtRef.current = null;
    leftSiteRef.current = false;
    setWaitingInAd(false);
    setWarning('');
    setUnlocked(false);
    if (!task) return;
    setSecondsLeft(Math.max(30, task.durationSeconds || 30));
  }, [task]);

  // Countdown runs ONLY after the user clicks an ad link (waitingInAd === true)
  useEffect(() => {
    if (!task || unlocked || !waitingInAd) return;
    const tick = () => {
      if (!adOpenedAtRef.current) return;
      const elapsed = Math.floor((Date.now() - adOpenedAtRef.current) / 1000);
      const remaining = Math.max(0, requiredSeconds - elapsed);
      setSecondsLeft(remaining);
      if (remaining === 0 && !leftSiteRef.current) {
        setWaitingInAd(false);
        setUnlocked(true);
        setWarning('');
        adOpenedAtRef.current = null;
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [task, unlocked, waitingInAd, requiredSeconds]);

  // Detect leaving the website and returning from an opened ad link
  useEffect(() => {
    if (!task || unlocked) return;

    const handleLeave = () => {
      if (adOpenedAtRef.current === null) return;
      if (!leftSiteRef.current) {
        leftSiteRef.current = true;
      }
    };

    const handleReturn = () => {
      if (!leftSiteRef.current || adOpenedAtRef.current === null) return;
      leftSiteRef.current = false;

      const elapsed = Math.floor((Date.now() - adOpenedAtRef.current) / 1000);
      adOpenedAtRef.current = null;
      setWaitingInAd(false);

      if (elapsed >= requiredSeconds) {
        setSecondsLeft(0);
        setUnlocked(true);
        setWarning('');
      } else {
        setSecondsLeft(requiredSeconds);
        setUnlocked(false);
        setWarning(
          `${requiredSeconds} সেকেন্ড পূর্ণ হওয়ার আগে বিজ্ঞাপন থেকে ফিরে এসেছেন (${elapsed} সেকেন্ড ছিলেন)। টাস্ক সম্পন্ন হয়নি—আবার বিজ্ঞাপনে ক্লিক করুন।`,
        );
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        handleLeave();
      } else {
        handleReturn();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', handleLeave);
    window.addEventListener('focus', handleReturn);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', handleLeave);
      window.removeEventListener('focus', handleReturn);
    };
  }, [task, unlocked, requiredSeconds]);

  if (!task) return null;

  const slotId =
    task.type === 'rewarded'
      ? settings.rewardedAdSlotId
      : settings.interstitialAdSlotId;
  const safeAdUrl = formatSafeHttpUrl(task.adTagUrl || DEFAULT_DIRECT_AD_URL);
  const extraAdUrls = DIRECT_AD_URLS.filter((url) => url !== safeAdUrl);

  const handleAdLinkClick = () => {
    if (unlocked) return;
    adOpenedAtRef.current = Date.now();
    leftSiteRef.current = false;
    setSecondsLeft(requiredSeconds);
    setWaitingInAd(true);
    setWarning('');
  };

  const handleClaim = async () => {
    if (claiming || !unlocked || secondsLeft > 0) return;
    setClaiming(true);
    try {
      await onComplete(task);
      onClose();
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
            {task.type === 'rewarded'
              ? 'Rewarded Video Ad'
              : 'Popup / Interstitial Ad'}
          </h2>
          <button
            type="button"
            onClick={onClose}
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
              ? `${settings.adNetworkName || 'Ad Network'} · Unit: ${slotId}`
              : `${settings.adNetworkName || 'Ad Network'} বিজ্ঞাপন স্লট`}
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
                বিজ্ঞাপন ওপেন করুন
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

        <div className="font-display text-4xl font-extrabold text-[#facc15] tabular-nums">
          {secondsLeft}
        </div>
        <p className="mt-1 text-xs leading-relaxed text-[#9ca6c8]">
          {unlocked
            ? `সময় সম্পন্ন হয়েছে! +${task.rewardPoints} পয়েন্ট সংগ্রহ করুন।`
            : waitingInAd
              ? `বিজ্ঞাপন পেজে কমপক্ষে ${requiredSeconds} সেকেন্ড থাকুন, তারপর ফিরে আসুন।`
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
            onClick={onClose}
            className="min-h-[44px] flex-1 rounded-xl border border-[#303864] bg-[#1b2142] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#252d57]"
          >
            বন্ধ করুন
          </button>
          <button
            type="button"
            disabled={!unlocked || secondsLeft > 0 || claiming}
            onClick={handleClaim}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#7c3aed] to-[#9333ea] px-4 py-2.5 text-sm font-bold text-white transition hover:opacity-95 disabled:opacity-50"
          >
            <Coins className="h-4 w-4 text-[#facc15]" />
            {claiming ? 'যোগ হচ্ছে...' : `+${task.rewardPoints} পয়েন্ট নিন`}
          </button>
        </div>
      </div>
    </div>
  );
}
