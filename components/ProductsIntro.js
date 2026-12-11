'use client';

import { useEffect, useRef, useState } from 'react';

const VIDEO_SRC = '/videos/flowitec-pump-intro.webm';
// Give up on the intro if the video hasn't started by then (slow connection)
const START_TIMEOUT_MS = 3000;
// Hard cap in case playback stalls part-way
const MAX_DURATION_MS = 12000;
const FADE_MS = 600;

// Safari can't render VP9 alpha, so the transparent background would show as black
function canShowTransparentWebm() {
  const ua = navigator.userAgent;
  const isSafari = /Safari\//.test(ua) && !/(Chrome|Chromium|CriOS|Edg|OPR|Android)\//.test(ua);
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isSafari || isIOS) return false;
  return document.createElement('video').canPlayType('video/webm; codecs="vp9"') !== '';
}

export default function ProductsIntro() {
  const [phase, setPhase] = useState('playing'); // playing | fading | done
  const [visible, setVisible] = useState(false);
  const videoRef = useRef(null);

  const finish = () => setPhase((p) => (p === 'playing' ? 'fading' : p));

  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Don't spend a visitor's data on a decorative video when they've asked to save data or are on 2G
    const connection = navigator.connection;
    const constrained = connection?.saveData || ['slow-2g', '2g'].includes(connection?.effectiveType);
    if (reducedMotion || constrained || !canShowTransparentWebm()) {
      setPhase('done');
      return;
    }

    const video = videoRef.current;
    let started = false;
    const onPlaying = () => { started = true; setVisible(true); };
    video?.addEventListener('playing', onPlaying);
    // autoPlay may have started before this effect ran, so the 'playing' event can be missed;
    // play() resolves once playback is under way either way
    if (video && !video.paused && video.currentTime > 0) onPlaying();
    video?.play().then(onPlaying).catch(finish);

    const startTimer = setTimeout(() => { if (!started) finish(); }, START_TIMEOUT_MS);
    const maxTimer = setTimeout(finish, MAX_DURATION_MS);

    const onKey = (e) => { if (e.key === 'Escape') finish(); };
    window.addEventListener('keydown', onKey);

    return () => {
      video?.removeEventListener('playing', onPlaying);
      clearTimeout(startTimer);
      clearTimeout(maxTimer);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  useEffect(() => {
    if (phase === 'fading') {
      const t = setTimeout(() => setPhase('done'), FADE_MS);
      return () => clearTimeout(t);
    }
  }, [phase]);

  // Stop the page scrolling underneath while the intro plays
  useEffect(() => {
    if (phase === 'done') return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [phase]);

  if (phase === 'done') return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-white/20 backdrop-blur-md transition-opacity ease-out"
      style={{ opacity: phase === 'fading' ? 0 : 1, transitionDuration: `${FADE_MS}ms` }}
    >
      <video
        ref={videoRef}
        src={VIDEO_SRC}
        muted
        playsInline
        autoPlay
        preload="auto"
        aria-hidden="true"
        onEnded={finish}
        onError={finish}
        className="w-[70vw] max-w-[380px] object-contain bg-transparent transition-all ease-out"
        style={{
          opacity: visible && phase === 'playing' ? 1 : 0,
          transform: visible && phase === 'playing' ? 'scale(1)' : 'scale(0.9)',
          transitionDuration: `${FADE_MS}ms`,
        }}
      />
      <button
        type="button"
        onClick={finish}
        className="absolute bottom-6 right-6 rounded-full bg-white/80 px-5 py-2 text-sm font-medium text-gray-800 shadow hover:bg-white focus:outline-none focus:ring-2 focus:ring-primary"
      >
        Skip
      </button>
    </div>
  );
}
