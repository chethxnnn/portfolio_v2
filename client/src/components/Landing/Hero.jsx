import { motion, AnimatePresence } from 'framer-motion';
import { useMemo, useRef, useState, useEffect, useCallback } from 'react';
import { useMagnetometer } from '../../hooks/useMagnetometer';

const WORDS = [
  "EDITOR", "CREATOR", "DEVELOPER", "SHOOTER", "DIRECTOR", "SPEAKER", "THINKER",
  "VIBE-CODER", "FRONTEND", "BACKEND", "FULLSTACK", "AI", "LLMs", "AGENTS",
  "REACT", "NODE.JS", "MONGODB", "JAVASCRIPT", "PYTHON", "TAILWIND",
  "PREMIERE PRO", "CAPCUT", "CANVA", "TIMBRE", "DSLR", "CINEMATOGRAPHY",
  "YOUTUBER", "STORYTELLER", "DESIGNER", "UI/UX", "MERN", "KPMG",
  "VARCONS", "ENTREPRENEUR", "VISIONARY", "ENGINEER", "ARCHITECT",
  "DEBUGGER", "HACKER", "PHOTOGRAPHY", "TYPOGRAPHY", "COLOR GRADING",
  "SCRIPT WRITER", "SOCIAL STRATEGY", "CREATIVE", "MAKER"
];

const NORMAL_SIZES = ['text-2xl', 'text-3xl', 'text-4xl', 'text-5xl', 'text-6xl', 'text-7xl'];
const BIG_SIZES = ['text-7xl', 'text-8xl', 'text-9xl', 'text-[10rem]'];
const WEIGHTS = ['font-extralight', 'font-light', 'font-normal', 'font-medium', 'font-bold', 'font-black'];
const FONTS = ['font-sans', 'font-mono', 'font-serif'];
const STYLES = ['outline', 'muted', 'solid'];

const WEIGHT_FACTOR = {
  'font-extralight': 0.68,
  'font-light': 0.78,
  'font-normal': 0.88,
  'font-medium': 0.98,
  'font-bold': 1.1,
  'font-black': 1.22,
};

const STYLE_FACTOR = {
  solid: 1.0,
  outline: 0.74,
  muted: 0.46,
};

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

const shuffle = (array) => [...array].sort(() => Math.random() - 0.5);

const getRandomDifferent = (array, previousValue) => {
  let newValue;
  do {
    newValue = array[Math.floor(Math.random() * array.length)];
  } while (newValue === previousValue && array.length > 1);
  return newValue;
};

const BellIcon = ({ ringing = false, muted = false }) => (
  <motion.svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="w-4 h-4 shrink-0"
    animate={
      ringing
        ? { rotate: [0, -18, 18, -14, 14, -8, 8, 0] }
        : { rotate: 0 }
    }
    transition={{ duration: 0.75, ease: 'easeInOut' }}
    style={{ transformOrigin: '50% 15%' }}
  >
    <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    {muted && <line x1="3" y1="3" x2="21" y2="21" />}
  </motion.svg>
);

const MagnetGlyph = ({ className = 'w-3.5 h-3.5' }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <path d="m6 15-4-4 6.75-6.77a7.79 7.79 0 0 1 11 11L13 22l-4-4 6.39-6.36a2.14 2.14 0 0 0-3-3L6 15" />
    <path d="m5 8 4 4" />
    <path d="m12 15 4 4" />
  </svg>
);

const MarqueeWord = ({ word, registerWord }) => {
  const physicsRef = useRef(null);
  const innerRef = useRef(null);

  useEffect(() => {
    const unregister = registerWord({
      physicsEl: physicsRef.current,
      innerEl: innerRef.current,
      isOutline: word.isOutline,
      susceptibility: word.susceptibility,
      jitter: word.jitter,
    });
    return unregister;
  }, [registerWord, word.isOutline, word.susceptibility, word.jitter]);

  return (
    <span
      className="inline-block"
      style={{ transform: `translateY(${word.translateY})` }}
    >
      <span
        ref={physicsRef}
        className="inline-block will-change-transform relative"
      >
        <span
          ref={innerRef}
          className={`inline-block cursor-pointer transition-colors duration-200 ${word.font} ${word.size} ${word.weight} ${word.styleClass}`}
          style={word.isOutline ? { WebkitTextStroke: '1.5px rgba(255,255,255,0.7)' } : undefined}
        >
          {word.text}
        </span>
      </span>
    </span>
  );
};

const MarqueeRow = ({ items, direction, duration, registerTrack, registerWord }) => {
  const trackRef = useRef(null);

  useEffect(() => {
    const el = trackRef.current;
    if (!el || typeof el.animate !== 'function') return;

    const keyframes =
      direction === 'left'
        ? [{ transform: 'translate3d(0%, 0, 0)' }, { transform: 'translate3d(-50%, 0, 0)' }]
        : [{ transform: 'translate3d(-50%, 0, 0)' }, { transform: 'translate3d(0%, 0, 0)' }];

    const anim = el.animate(keyframes, {
      duration: duration * 1000,
      iterations: Infinity,
      easing: 'linear',
    });

    const unregister = registerTrack(anim);
    return () => {
      unregister();
      anim.cancel();
    };
  }, [direction, duration, registerTrack]);

  return (
    <div className="flex whitespace-nowrap overflow-visible items-center -my-2">
      <div ref={trackRef} className="flex items-center w-max will-change-transform">
        <div className="flex gap-4 md:gap-16 pr-4 md:pr-16 items-center">
          {items.map((w, i) => (
            <MarqueeWord key={`a-${i}`} word={w} registerWord={registerWord} />
          ))}
        </div>
        <div className="flex gap-4 md:gap-16 pr-4 md:pr-16 items-center">
          {items.map((w, i) => (
            <MarqueeWord key={`b-${i}`} word={w} registerWord={registerWord} />
          ))}
        </div>
      </div>
    </div>
  );
};

const Hero = ({ isBootOverlayOpen = false }) => {
  const sectionRef = useRef(null);
  const [isHeroInView, setIsHeroInView] = useState(true);
  const [isDesktopFinePointer, setIsDesktopFinePointer] = useState(false);

  // Track whether Hero is visible so shake/magnet mode stays strictly on the first page
  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsHeroInView(entry.isIntersecting);
      },
      { threshold: 0.12 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Detect desktop mouse capability for unobtrusive desktop hint
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(pointer: fine)');
    setIsDesktopFinePointer(mq.matches);
    const onChange = (e) => setIsDesktopFinePointer(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  const magnetEnabledOnHero = isHeroInView && !isBootOverlayOpen;
  const {
    active: magnetModeActive,
    calibrating,
    magnetDetected,
    strongMagnet,
    remainingSeconds,
    needsPermission,
    permissionDenied,
    grantPermission,
    notification,
    forceRef,
    turnOff,
  } = useMagnetometer({ enabled: magnetEnabledOnHero });

  // Registry of track Web Animations & physics word nodes (mutated without React re-renders)
  const tracksRef = useRef(new Set());
  const wordsRef = useRef(new Set());
  const pointerRef = useRef({ active: false, x: 0, y: 0, down: false });
  const magnetModeActiveRef = useRef(false);
  const rafIdRef = useRef(null);
  const lastFrameTsRef = useRef(0);
  const currentRateRef = useRef(1);

  useEffect(() => {
    magnetModeActiveRef.current = magnetModeActive;
  }, [magnetModeActive]);

  const registerTrack = useCallback((anim) => {
    tracksRef.current.add(anim);
    return () => tracksRef.current.delete(anim);
  }, []);

  const registerWord = useCallback((entry) => {
    const node = {
      ...entry,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      rot: 0,
      scale: 1,
      lit: false,
      activeLayer: false,
    };
    wordsRef.current.add(node);
    return () => wordsRef.current.delete(node);
  }, []);

  const applyMarqueeRate = useCallback((targetRate) => {
    const prevRate = currentRateRef.current;
    const nextRate = prevRate + (targetRate - prevRate) * 0.14;
    const settled = Math.abs(nextRate - targetRate) < 0.005 ? targetRate : nextRate;
    if (Math.abs(settled - prevRate) < 0.0005 && settled === prevRate) return false;

    currentRateRef.current = settled;
    tracksRef.current.forEach((anim) => {
      try {
        anim.playbackRate = settled;
      } catch {
        // Ignore stopped animations
      }
    });
    return settled !== targetRate;
  }, []);

  const stepPhysics = useCallback(function tick(now) {
    const last = lastFrameTsRef.current || now;
    lastFrameTsRef.current = now;
    const dt = clamp((now - last) / 1000, 0.004, 0.032);

    const mobileActive = magnetModeActiveRef.current;
    const mobileForce = forceRef.current;
    const mobilePulling = mobileActive && mobileForce.magnitude > 0.025;
    const pointer = pointerRef.current;
    const desktopPulling = !mobileActive && pointer.active;

    // Smoothly pause marquee when physical magnet pulls or user holds desktop surge click
    const shouldFreezeMarquee = mobilePulling || (desktopPulling && pointer.down);
    const rateStillChanging = applyMarqueeRate(shouldFreezeMarquee ? 0 : 1);

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const isPulling = mobilePulling || desktopPulling;

    // Batch-read DOM rects BEFORE computing/writing transforms to eliminate layout thrashing
    const measurements = [];
    if (isPulling) {
      wordsRef.current.forEach((w) => {
        if (!w.physicsEl) return;
        const rect = w.physicsEl.getBoundingClientRect();
        measurements.push({ w, rect });
      });
    } else {
      wordsRef.current.forEach((w) => {
        measurements.push({ w, rect: null });
      });
    }

    let anyMoving = false;
    const stiffness = mobilePulling ? 175 : 210;
    const damping = mobilePulling ? 17 : 20;

    // Compute mobile pole center in screen space for natural cluster gradient
    const planarMag = Math.hypot(mobileForce.x, mobileForce.y);
    const poleX = planarMag >= 0.2 ? vw * (0.5 + mobileForce.x * 0.44) : vw * 0.5;
    const poleY = planarMag >= 0.2 ? vh * (0.42 + mobileForce.y * 0.42) : vh * 0.24;
    const mobileMaxPull = Math.min(135, vw * 0.34);

    const desktopRadius = pointer.down ? 440 : 270;
    const desktopMaxPull = pointer.down ? 148 : 74;

    for (let i = 0; i < measurements.length; i++) {
      const { w, rect } = measurements[i];
      if (!w.physicsEl) continue;

      let tx = 0;
      let ty = 0;
      let targetRot = 0;
      let targetScale = 1;
      let shouldLight = false;

      if (rect) {
        const visible =
          rect.right >= -140 &&
          rect.left <= vw + 140 &&
          rect.bottom >= -140 &&
          rect.top <= vh + 140;

        if (visible) {
          const cx = rect.left + rect.width * 0.5 - w.x;
          const cy = rect.top + rect.height * 0.5 - w.y;

          if (mobilePulling) {
            const dxPole = poleX - cx;
            const dyPole = poleY - cy;
            const poleDist = Math.hypot(dxPole, dyPole);
            const normPoleDist = clamp(poleDist / Math.max(vw, vh), 0, 1);

            // Words closer to the magnet pole pull harder, creating magnetic bunching
            const gradientBoost = 0.65 + (1 - normPoleDist) * 0.7;
            const strength = mobileForce.magnitude * w.susceptibility * w.jitter * gradientBoost;

            if (planarMag >= 0.2) {
              const dirX = mobileForce.x * 0.72 + (dxPole / Math.max(1, poleDist)) * 0.28;
              const dirY = mobileForce.y * 0.72 + (dyPole / Math.max(1, poleDist)) * 0.28;
              tx = dirX * mobileMaxPull * strength;
              ty = dirY * mobileMaxPull * strength;
              targetRot = clamp(dirX * 10 * strength, -12, 12);
            } else {
              // Z-axis magnet held straight above phone -> swarm toward upper earpiece sensor
              const pull = Math.min(poleDist * 0.65, mobileMaxPull) * strength;
              tx = (dxPole / Math.max(1, poleDist)) * pull;
              ty = (dyPole / Math.max(1, poleDist)) * pull;
              targetRot = clamp((dxPole / vw) * 14 * strength, -10, 10);
            }

            targetScale = 1 + 0.12 * clamp(strength, 0, 1);
            shouldLight = mobileForce.magnitude * w.susceptibility > 0.34;
          } else if (desktopPulling) {
            const dx = pointer.x - cx;
            const dy = pointer.y - cy;
            const dist = Math.hypot(dx, dy);

            if (dist < desktopRadius) {
              const falloff = Math.pow(1 - dist / desktopRadius, 1.45);
              const pullAmount =
                Math.min(dist * 0.78, desktopMaxPull) * falloff * w.susceptibility * w.jitter;

              tx = (dx / Math.max(1, dist)) * pullAmount;
              ty = (dy / Math.max(1, dist)) * pullAmount;
              targetRot = clamp((dx / desktopRadius) * 12 * falloff, -10, 10);
              targetScale = 1 + (pointer.down ? 0.16 : 0.09) * falloff * w.susceptibility;
              shouldLight = falloff * w.susceptibility > (pointer.down ? 0.18 : 0.28);
            }
          }
        }
      }

      // Skip dormant words completely
      const isDormant =
        tx === 0 &&
        ty === 0 &&
        Math.abs(w.x) < 0.15 &&
        Math.abs(w.y) < 0.15 &&
        Math.abs(w.vx) < 0.08 &&
        Math.abs(w.vy) < 0.08 &&
        Math.abs(w.rot) < 0.08 &&
        Math.abs(w.scale - 1) < 0.002;

      if (isDormant) {
        if (w.x !== 0 || w.y !== 0 || w.lit || w.activeLayer) {
          w.x = 0;
          w.y = 0;
          w.vx = 0;
          w.vy = 0;
          w.rot = 0;
          w.scale = 1;
          w.physicsEl.style.transform = '';
          w.physicsEl.style.zIndex = '';
          w.activeLayer = false;
          if (w.innerEl && w.lit) {
            w.innerEl.style.color = '';
            w.innerEl.style.webkitTextStroke = w.isOutline ? '1.5px rgba(255,255,255,0.7)' : '';
            w.innerEl.style.textShadow = '';
            w.lit = false;
          }
        }
        continue;
      }

      anyMoving = true;

      const ax = (tx - w.x) * stiffness - w.vx * damping;
      const ay = (ty - w.y) * stiffness - w.vy * damping;
      w.vx += ax * dt;
      w.vy += ay * dt;
      w.x += w.vx * dt;
      w.y += w.vy * dt;
      w.rot += (targetRot - w.rot) * 0.2;
      w.scale += (targetScale - w.scale) * 0.2;

      w.physicsEl.style.transform = `translate3d(${w.x.toFixed(2)}px, ${w.y.toFixed(2)}px, 0) rotate(${w.rot.toFixed(2)}deg) scale(${w.scale.toFixed(3)})`;

      const wantLayer = Math.hypot(w.x, w.y) > 4 || shouldLight;
      if (wantLayer !== w.activeLayer) {
        w.physicsEl.style.zIndex = wantLayer ? '40' : '';
        w.activeLayer = wantLayer;
      }

      if (w.innerEl && shouldLight !== w.lit) {
        if (shouldLight) {
          w.innerEl.style.color = 'var(--theme-white, #ffffff)';
          w.innerEl.style.webkitTextStroke = '0px transparent';
          w.innerEl.style.textShadow = '0 0 22px rgba(255,255,255,0.35)';
        } else {
          w.innerEl.style.color = '';
          w.innerEl.style.webkitTextStroke = w.isOutline ? '1.5px rgba(255,255,255,0.7)' : '';
          w.innerEl.style.textShadow = '';
        }
        w.lit = shouldLight;
      }
    }

    if (mobileActive || pointer.active || anyMoving || rateStillChanging) {
      rafIdRef.current = requestAnimationFrame(tick);
    } else {
      rafIdRef.current = null;
      lastFrameTsRef.current = 0;
    }
  }, [forceRef, applyMarqueeRate]);

  const wakePhysicsLoop = useCallback(() => {
    if (rafIdRef.current == null) {
      lastFrameTsRef.current = 0;
      rafIdRef.current = requestAnimationFrame(stepPhysics);
    }
  }, [stepPhysics]);

  useEffect(() => {
    if (magnetModeActive) {
      wakePhysicsLoop();
    }
  }, [magnetModeActive, magnetDetected, wakePhysicsLoop]);

  useEffect(() => {
    return () => {
      if (rafIdRef.current != null) {
        cancelAnimationFrame(rafIdRef.current);
      }
    };
  }, []);

  // Desktop mouse virtual magnet handlers (ignored on touch pointers)
  const handlePointerMove = (e) => {
    if (e.pointerType !== 'mouse' || magnetModeActiveRef.current) return;
    pointerRef.current.active = true;
    pointerRef.current.x = e.clientX;
    pointerRef.current.y = e.clientY;
    wakePhysicsLoop();
  };

  const handlePointerDown = (e) => {
    if (e.pointerType !== 'mouse' || magnetModeActiveRef.current) return;
    pointerRef.current.active = true;
    pointerRef.current.x = e.clientX;
    pointerRef.current.y = e.clientY;
    pointerRef.current.down = true;
    wakePhysicsLoop();
  };

  const handlePointerUp = (e) => {
    if (e.pointerType !== 'mouse') return;
    pointerRef.current.down = false;
    wakePhysicsLoop();
  };

  const handlePointerLeave = (e) => {
    if (e.pointerType !== 'mouse') return;
    pointerRef.current.active = false;
    pointerRef.current.down = false;
    wakePhysicsLoop();
  };

  const rows = useMemo(() => {
    const generatedRows = [];
    const shuffledWords = shuffle(WORDS);

    let prevWeight = null;
    let prevStyle = null;
    let prevFont = null;

    const masterItems = shuffledWords.map((text) => {
      const weight = getRandomDifferent(WEIGHTS, prevWeight);
      const style = getRandomDifferent(STYLES, prevStyle);
      const font = getRandomDifferent(FONTS, prevFont);

      prevWeight = weight;
      prevStyle = style;
      prevFont = font;

      const isOutline = style === 'outline';
      const isMuted = style === 'muted';
      const styleClass = isOutline
        ? 'text-transparent'
        : (isMuted ? 'text-[#333]' : 'text-white');

      const translateY = `${(Math.random() - 0.5) * 80}%`;
      const susceptibility =
        (STYLE_FACTOR[style] || 0.7) * (WEIGHT_FACTOR[weight] || 1.0);
      const jitter = 0.88 + Math.random() * 0.24;

      return { text, weight, font, isOutline, styleClass, translateY, susceptibility, jitter };
    });

    const WORDS_PER_ROW_ON_SCREEN = 9;

    for (let i = 0; i < 7; i++) {
      const offset = (masterItems.length - (i * WORDS_PER_ROW_ON_SCREEN)) % masterItems.length;
      const rowItemsData = [
        ...masterItems.slice(offset),
        ...masterItems.slice(0, offset),
      ];

      const isCenterRow = i === 3;
      let prevRowSize = null;
      const finalRowItems = rowItemsData.map((item) => {
        const sizePool = isCenterRow ? BIG_SIZES : NORMAL_SIZES;
        const size = getRandomDifferent(sizePool, prevRowSize);
        prevRowSize = size;
        return { ...item, size };
      });

      generatedRows.push({
        id: i,
        items: finalRowItems,
        direction: i % 2 === 0 ? 'left' : 'right',
        duration: Math.random() * 60 + 80,
      });
    }
    return generatedRows;
  }, []);

  // Build live Bell Message banner details
  const showBellBanner = isHeroInView && (magnetModeActive || notification);
  let bannerTitle = notification?.title || '';
  let bannerSubtitle = notification?.subtitle || '';

  if (magnetModeActive) {
    bannerTitle = 'Magnetic Mode is ON';
    if (calibrating) {
      bannerSubtitle = 'Calibrating sensors... hold steady';
    } else if (strongMagnet) {
      bannerSubtitle = 'Strong magnet locked • Holding mode active';
    } else if (magnetDetected) {
      bannerSubtitle = `Magnet field detected • ${remainingSeconds}s • Double-shake off`;
    } else {
      bannerSubtitle = `Bring a magnet near • ${remainingSeconds}s • Double-shake off`;
    }
  }

  return (
    <section
      ref={sectionRef}
      onPointerMove={handlePointerMove}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      className="min-h-screen flex flex-col justify-between relative overflow-hidden bg-black select-none py-8"
    >
      {/* Bell Message Notification Banner (Hero-only) */}
      <div className="absolute top-32 md:top-8 inset-x-0 px-4 flex justify-center z-40 pointer-events-none">
        <AnimatePresence mode="wait">
          {showBellBanner && (
            <motion.div
              key={notification?.id || 'magnet-on'}
              initial={{ opacity: 0, y: -16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 420, damping: 28 }}
              className="w-full max-w-sm pointer-events-auto"
            >
            <div className="relative overflow-hidden rounded-full bg-[#0a0a0a]/90 backdrop-blur-md border border-white/25 px-4 py-2.5 shadow-[0_0_30px_rgba(255,255,255,0.12)] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="relative w-7 h-7 rounded-full bg-white/10 border border-white/20 flex items-center justify-center text-white shrink-0">
                  <BellIcon
                    ringing={magnetModeActive || notification?.type === 'armed'}
                    muted={notification?.type === 'off' || notification?.type === 'timeout'}
                  />
                  {magnetModeActive && (
                    <span
                      className={`absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full ${
                        strongMagnet
                          ? 'bg-white animate-ping'
                          : magnetDetected
                            ? 'bg-white animate-pulse'
                            : 'bg-white/70'
                      }`}
                    />
                  )}
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] font-bold tracking-[0.12em] uppercase text-white truncate">
                      {bannerTitle}
                    </span>
                    {magnetModeActive && (
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-white/80 shrink-0">
                        {strongMagnet ? 'LOCKED' : `${remainingSeconds}s`}
                      </span>
                    )}
                  </div>
                  <p className="font-mono text-[9px] tracking-[0.06em] text-[#999999] truncate">
                    {bannerSubtitle}
                  </p>
                </div>
              </div>

              {magnetModeActive && (
                <button
                  type="button"
                  onClick={() => turnOff('shake')}
                  className="font-mono text-[9px] uppercase tracking-[0.15em] text-[#888888] hover:text-white border border-white/15 rounded-full px-2.5 py-1 transition-colors shrink-0"
                >
                  Off
                </button>
              )}

              {/* Countdown progress underline */}
              {magnetModeActive && (
                <div
                  className={`absolute bottom-0 left-0 h-[1.5px] transition-all duration-300 ${
                    strongMagnet ? 'bg-white animate-pulse w-full' : 'bg-white/60'
                  }`}
                  style={
                    strongMagnet
                      ? undefined
                      : { width: `${clamp((remainingSeconds / 60) * 100, 0, 100)}%` }
                  }
                />
              )}
            </div>
          </motion.div>
        )}
        </AnimatePresence>
      </div>

      {/* iOS Motion Permission Chip (only rendered on iOS Safari before sensor permission is granted) */}
      <AnimatePresence>
        {isHeroInView && needsPermission && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="absolute bottom-20 left-4 md:bottom-8 md:left-8 z-40 pointer-events-auto"
          >
            <button
              type="button"
              onClick={grantPermission}
              className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#0a0a0a]/85 backdrop-blur-md border border-white/25 hover:border-white/60 text-white font-mono text-[9px] md:text-[10px] uppercase tracking-[0.15em] shadow-xl transition-all"
            >
              <MagnetGlyph className="w-3 h-3" />
              <span>
                {permissionDenied ? 'Sensors Blocked (Enable in Safari)' : 'Tap to Arm Shake Magnet'}
              </span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Subtle Desktop Virtual Magnet Hint */}
      {isDesktopFinePointer && !magnetModeActive && (
        <div className="hidden md:flex items-center gap-2 absolute bottom-8 left-8 z-30 pointer-events-none opacity-45">
          <MagnetGlyph className="w-3 h-3 text-white" />
          <span className="font-mono text-[9px] uppercase tracking-[0.2em] text-[#888888]">
            Cursor Magnet Active • Hold Click to Surge
          </span>
        </div>
      )}

      {/* Container specifically designed to be much wider than viewport so scrolling x:-50% is seamless */}
      <div className="relative z-10 flex flex-col justify-between flex-grow h-full w-[300vw] -ml-[100vw]">
        {rows.map((row) => (
          <MarqueeRow
            key={row.id}
            items={row.items}
            direction={row.direction}
            duration={row.duration}
            registerTrack={registerTrack}
            registerWord={registerWord}
          />
        ))}
      </div>

      {/* Fade masks for the left, right, top, and bottom edges */}
      <div className="absolute inset-y-0 left-0 w-24 md:w-48 bg-gradient-to-r from-black to-transparent z-20 pointer-events-none" />
      <div className="absolute inset-y-0 right-0 w-24 md:w-48 bg-gradient-to-l from-black to-transparent z-20 pointer-events-none" />
      <div className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black to-transparent z-20 pointer-events-none" />
      <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black to-transparent z-20 pointer-events-none" />
    </section>
  );
};

export default Hero;
