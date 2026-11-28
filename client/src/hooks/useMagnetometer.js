import { useState, useEffect, useRef, useCallback } from 'react';

const DURATION_MS = 60_000;
const STRONG_HOLD_MIN_MS = 15_000;
const CALIBRATION_SETTLE_MS = 250;
const CALIBRATION_TOTAL_MS = 650;

// Shake tuning (linear acceleration m/s^2 with gravity removed)
const SHAKE_PEAK_THRESHOLD = 12.0;
const SHAKE_RESET_THRESHOLD = 5.5;
const MIN_PEAK_GAP_MS = 220;
const DOUBLE_SHAKE_WINDOW_MS = 1800;
const TOGGLE_COOLDOWN_MS = 1500;

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

const shortestAngleDiffDeg = (a, b) => {
  let d = (a - b) % 360;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
};

const wrapRad = (rad) => {
  let r = rad % (Math.PI * 2);
  if (r > Math.PI) r -= Math.PI * 2;
  if (r < -Math.PI) r += Math.PI * 2;
  return r;
};

/**
 * W3C DeviceOrientation intrinsic Z-X'-Y'' rotation matrix (Device -> World).
 */
const mat3FromEuler = (alphaDeg, betaDeg, gammaDeg) => {
  const a = alphaDeg * DEG2RAD;
  const b = betaDeg * DEG2RAD;
  const g = gammaDeg * DEG2RAD;

  const cA = Math.cos(a), sA = Math.sin(a);
  const cB = Math.cos(b), sB = Math.sin(b);
  const cG = Math.cos(g), sG = Math.sin(g);

  return [
    cA * cG - sA * sB * sG, -cB * sA, cA * sG + cG * sA * sB,
    cG * sA + cA * sB * sG,  cA * cB, sA * sG - cA * cG * sB,
   -cB * sG,                 sB,      cB * cG,
  ];
};

const rotZ = (rad) => {
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return [
    c, -s, 0,
    s,  c, 0,
    0,  0, 1,
  ];
};

const mulMat3 = (A, B) => [
  A[0] * B[0] + A[1] * B[3] + A[2] * B[6],
  A[0] * B[1] + A[1] * B[4] + A[2] * B[7],
  A[0] * B[2] + A[1] * B[5] + A[2] * B[8],

  A[3] * B[0] + A[4] * B[3] + A[5] * B[6],
  A[3] * B[1] + A[4] * B[4] + A[5] * B[7],
  A[3] * B[2] + A[4] * B[5] + A[5] * B[8],

  A[6] * B[0] + A[7] * B[3] + A[8] * B[6],
  A[6] * B[1] + A[7] * B[4] + A[8] * B[7],
  A[6] * B[2] + A[7] * B[5] + A[8] * B[8],
];

const transposeMat3 = (M) => [
  M[0], M[3], M[6],
  M[1], M[4], M[7],
  M[2], M[5], M[8],
];

// Lazy shared AudioContext unlocked on user gesture for soft bell chime
let sharedAudioCtx = null;

const unlockAudio = () => {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
  } catch {
    // Ignore audio restrictions silently
  }
};

const playBellChime = (kind) => {
  try {
    if (!sharedAudioCtx || sharedAudioCtx.state !== 'running') return;
    const now = sharedAudioCtx.currentTime;
    const notes = kind === 'on' ? [587.33, 880.0] : [659.25, 440.0];

    notes.forEach((freq, idx) => {
      const start = now + idx * 0.085;
      const osc = sharedAudioCtx.createOscillator();
      const harmonic = sharedAudioCtx.createOscillator();
      const gain = sharedAudioCtx.createGain();
      const hGain = sharedAudioCtx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      harmonic.type = 'triangle';
      harmonic.frequency.setValueAtTime(freq * 2, start);
      hGain.gain.setValueAtTime(0.18, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.065, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.55);

      osc.connect(gain);
      harmonic.connect(hGain);
      hGain.connect(gain);
      gain.connect(sharedAudioCtx.destination);

      osc.start(start);
      harmonic.start(start);
      osc.stop(start + 0.6);
      harmonic.stop(start + 0.6);
    });
  } catch {
    // Never fail UX over audio errors
  }
};

const vibrateSoft = (pattern) => {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore unsupported environments
  }
};

/**
 * Hero-only double-shake Magnetometer hook.
 * Combines DeviceMotion double-shake detection, 60s timeout with strong-magnet
 * hold, raw Magnetometer API (when exposed), and 3D differential compass-vs-gyro
 * magnetic distortion tracking across Android Chrome and iOS Safari.
 */
export const useMagnetometer = ({ enabled = true } = {}) => {
  const [active, setActive] = useState(false);
  const [calibrating, setCalibrating] = useState(false);
  const [magnetDetected, setMagnetDetected] = useState(false);
  const [strongMagnet, setStrongMagnet] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState(60);
  const [notification, setNotification] = useState(null);

  const requiresExplicitPermission =
    typeof window !== 'undefined' &&
    typeof DeviceMotionEvent !== 'undefined' &&
    typeof DeviceMotionEvent.requestPermission === 'function';

  const [needsPermission, setNeedsPermission] = useState(requiresExplicitPermission);
  const [permissionGranted, setPermissionGranted] = useState(!requiresExplicitPermission);
  const [permissionDenied, setPermissionDenied] = useState(false);

  // 60fps mutable ref read inside Hero rAF physics loop without React re-renders
  const forceRef = useRef({
    detected: false,
    strong: false,
    x: 0,
    y: 0,
    z: 0,
    magnitude: 0,
    distortDeg: 0,
    source: 'none',
  });

  const activeRef = useRef(false);
  const strongMagnetRef = useRef(false);
  const enabledRef = useRef(enabled);
  const remainingMsRef = useRef(DURATION_MS);
  const linearMagRef = useRef(0);
  const notifCounterRef = useRef(0);
  const notifTimerRef = useRef(null);

  useEffect(() => {
    enabledRef.current = enabled;
  }, [enabled]);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    strongMagnetRef.current = strongMagnet;
  }, [strongMagnet]);

  // Passive audio unlock listener so double-shake chime can play if user interacted
  useEffect(() => {
    const handleUnlock = () => unlockAudio();
    window.addEventListener('pointerdown', handleUnlock, { passive: true, once: true });
    window.addEventListener('touchstart', handleUnlock, { passive: true, once: true });
    return () => {
      window.removeEventListener('pointerdown', handleUnlock);
      window.removeEventListener('touchstart', handleUnlock);
    };
  }, []);

  const pushNotification = useCallback((type, title, subtitle, autoHideMs = 0) => {
    if (notifTimerRef.current) {
      clearTimeout(notifTimerRef.current);
      notifTimerRef.current = null;
    }
    notifCounterRef.current += 1;
    const id = notifCounterRef.current;
    setNotification({ id, type, title, subtitle });

    if (autoHideMs > 0) {
      notifTimerRef.current = setTimeout(() => {
        setNotification((prev) => (prev && prev.id === id ? null : prev));
      }, autoHideMs);
    }
  }, []);

  const turnOn = useCallback(() => {
    remainingMsRef.current = DURATION_MS;
    setRemainingSeconds(Math.ceil(DURATION_MS / 1000));
    setMagnetDetected(false);
    setStrongMagnet(false);
    setCalibrating(true);
    setActive(true);
    activeRef.current = true;
    forceRef.current = {
      detected: false,
      strong: false,
      x: 0,
      y: 0,
      z: 0,
      magnitude: 0,
      distortDeg: 0,
      source: 'none',
    };

    playBellChime('on');
    vibrateSoft([35, 60, 45]);
    pushNotification(
      'on',
      'Magnetic Mode is ON',
      'Hold a magnet near phone • Double-shake to turn off'
    );
  }, [pushNotification]);

  const turnOff = useCallback((reason = 'shake') => {
    setActive(false);
    activeRef.current = false;
    setCalibrating(false);
    setMagnetDetected(false);
    setStrongMagnet(false);
    strongMagnetRef.current = false;
    forceRef.current = {
      detected: false,
      strong: false,
      x: 0,
      y: 0,
      z: 0,
      magnitude: 0,
      distortDeg: 0,
      source: 'none',
    };

    playBellChime('off');
    if (reason === 'shake') {
      vibrateSoft([50]);
    }

    pushNotification(
      reason === 'timeout' ? 'timeout' : 'off',
      reason === 'timeout' ? 'Magnetic Mode timed out' : 'Magnetic Mode is OFF',
      reason === 'timeout'
        ? 'No magnet detected • Double-shake to reactivate'
        : 'Double-shake anytime to reactivate',
      3000
    );
  }, [pushNotification]);

  // iOS explicit sensor permission handler (must run directly inside click/tap)
  const grantPermission = useCallback(async () => {
    try {
      const requests = [];
      if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
        requests.push(DeviceMotionEvent.requestPermission());
      }
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        requests.push(DeviceOrientationEvent.requestPermission());
      }

      const results = await Promise.all(requests);
      unlockAudio();
      const granted = results.every((r) => r === 'granted');

      if (granted) {
        setNeedsPermission(false);
        setPermissionGranted(true);
        setPermissionDenied(false);
        playBellChime('on');
        pushNotification(
          'armed',
          'Shake Sensors Armed',
          'Double-shake your phone to activate Magnetic Mode',
          3500
        );
      } else {
        setPermissionDenied(true);
      }
    } catch {
      setPermissionDenied(true);
    }
  }, [pushNotification]);

  // Turn off automatically if user leaves Hero (scrolls away or switches view)
  useEffect(() => {
    if (!enabled && activeRef.current) {
      turnOff('left-hero');
    }
  }, [enabled, turnOff]);

  // 1-minute countdown timer with strong-magnet hold
  useEffect(() => {
    if (!active) return;

    let lastTick = performance.now();
    const interval = setInterval(() => {
      const now = performance.now();
      const dt = now - lastTick;
      lastTick = now;

      if (strongMagnetRef.current) {
        if (remainingMsRef.current < STRONG_HOLD_MIN_MS) {
          remainingMsRef.current = STRONG_HOLD_MIN_MS;
          setRemainingSeconds(Math.ceil(remainingMsRef.current / 1000));
        }
        return;
      }

      remainingMsRef.current = Math.max(0, remainingMsRef.current - dt);
      setRemainingSeconds(Math.ceil(remainingMsRef.current / 1000));

      if (remainingMsRef.current <= 0) {
        turnOff('timeout');
      }
    }, 250);

    return () => clearInterval(interval);
  }, [active, turnOff]);

  // Double-shake detector (lightweight DeviceMotion listener)
  useEffect(() => {
    if (!permissionGranted || typeof window === 'undefined' || !('DeviceMotionEvent' in window)) {
      return;
    }

    let gravity = null;
    let lastEventTs = 0;
    let armedForNextPeak = true;
    let firstPeakTs = 0;
    let lastPeakTs = 0;
    let cooldownUntil = 0;

    const handleMotion = (event) => {
      const acc = event.accelerationIncludingGravity;
      if (!acc || acc.x == null || acc.y == null || acc.z == null) return;
      if (acc.x === 0 && acc.y === 0 && acc.z === 0) return;

      const now = performance.now();
      const dtSec = lastEventTs ? clamp((now - lastEventTs) / 1000, 0.005, 0.1) : 0.016;
      lastEventTs = now;

      if (!gravity) {
        gravity = { x: acc.x, y: acc.y, z: acc.z };
        return;
      }

      // Time-compensated low-pass filter isolates gravity regardless of 20-120Hz sensor rate
      const rc = 0.25;
      const gFactor = rc / (rc + dtSec);
      gravity.x = gFactor * gravity.x + (1 - gFactor) * acc.x;
      gravity.y = gFactor * gravity.y + (1 - gFactor) * acc.y;
      gravity.z = gFactor * gravity.z + (1 - gFactor) * acc.z;

      const linearMag = Math.hypot(
        acc.x - gravity.x,
        acc.y - gravity.y,
        acc.z - gravity.z
      );
      linearMagRef.current = linearMag;

      if (!enabledRef.current) {
        firstPeakTs = 0;
        return;
      }

      if (now < cooldownUntil) return;

      if (!armedForNextPeak && (linearMag < SHAKE_RESET_THRESHOLD || now - lastPeakTs > 320)) {
        armedForNextPeak = true;
      }

      if (firstPeakTs && now - firstPeakTs > DOUBLE_SHAKE_WINDOW_MS) {
        firstPeakTs = 0;
      }

      if (armedForNextPeak && linearMag >= SHAKE_PEAK_THRESHOLD && now - lastPeakTs >= MIN_PEAK_GAP_MS) {
        lastPeakTs = now;
        armedForNextPeak = false;

        if (!firstPeakTs) {
          firstPeakTs = now;
        } else {
          firstPeakTs = 0;
          cooldownUntil = now + TOGGLE_COOLDOWN_MS;
          if (activeRef.current) {
            turnOff('shake');
          } else {
            turnOn();
          }
        }
      }
    };

    window.addEventListener('devicemotion', handleMotion, { passive: true });
    return () => {
      window.removeEventListener('devicemotion', handleMotion);
      linearMagRef.current = 0;
    };
  }, [permissionGranted, turnOn, turnOff]);

  // Active magnetic sensor loop (runs ONLY while active === true)
  useEffect(() => {
    if (!active || !permissionGranted) return;

    const startTime = performance.now();
    let calibrationDone = false;
    let rawMagWorking = false;

    // Tier 1 state (W3C Magnetometer if exposed)
    let rawBaseline = null;
    let rawBaseMag = 0;
    const rawCalibSamples = [];
    let magSensor = null;

    // Tier 2 state (3D Orientation differential: Magnetic World vs Gyro World)
    let latestRelMat = null;
    let latestRelTs = 0;
    let absBaselineMat = null;

    let yawOffset = 0;
    let yawCalibSin = 0;
    let yawCalibCos = 0;
    let yawCalibCount = 0;
    let baselineHeading = null;
    let prevCompassHeading = null;
    let wasUsingRelative = false;

    let smoothFx = 0;
    let smoothFy = 0;
    let smoothFz = 0;
    let smoothMag = 0;
    let isCurrentlyDetected = false;
    let isCurrentlyStrong = false;

    const updateDetectionState = (detected, strong, fx, fy, fz, magnitude, distortDeg, source) => {
      const ema = detected ? 0.36 : 0.22;
      smoothFx += (fx - smoothFx) * ema;
      smoothFy += (fy - smoothFy) * ema;
      smoothFz += (fz - smoothFz) * ema;
      smoothMag += (magnitude - smoothMag) * ema;

      if (!detected && smoothMag < 0.015) {
        smoothFx = 0;
        smoothFy = 0;
        smoothFz = 0;
        smoothMag = 0;
      }

      forceRef.current = {
        detected,
        strong,
        x: smoothFx,
        y: smoothFy,
        z: smoothFz,
        magnitude: smoothMag,
        distortDeg,
        source,
      };

      if (detected !== isCurrentlyDetected) {
        isCurrentlyDetected = detected;
        setMagnetDetected(detected);
      }
      if (strong !== isCurrentlyStrong) {
        isCurrentlyStrong = strong;
        setStrongMagnet(strong);
      }
    };

    if (typeof window !== 'undefined' && 'Magnetometer' in window) {
      try {
        magSensor = new window.Magnetometer({ frequency: 60 });
        magSensor.addEventListener('reading', () => {
          if (!activeRef.current) return;
          const { x, y, z } = magSensor;
          if (x == null || y == null || z == null) return;

          const now = performance.now();
          const elapsed = now - startTime;
          if (elapsed < CALIBRATION_SETTLE_MS) return;

          const totalMag = Math.hypot(x, y, z);

          if (!calibrationDone) {
            rawCalibSamples.push({ x, y, z, totalMag });
            if (elapsed >= CALIBRATION_TOTAL_MS && rawCalibSamples.length >= 3) {
              const sum = rawCalibSamples.reduce(
                (acc, s) => ({
                  x: acc.x + s.x,
                  y: acc.y + s.y,
                  z: acc.z + s.z,
                  m: acc.m + s.totalMag,
                }),
                { x: 0, y: 0, z: 0, m: 0 }
              );
              const n = rawCalibSamples.length;
              rawBaseline = { x: sum.x / n, y: sum.y / n, z: sum.z / n };
              rawBaseMag = sum.m / n;
              calibrationDone = true;
              rawMagWorking = true;
              setCalibrating(false);
            }
            return;
          }

          if (!rawMagWorking || !rawBaseline) return;

          const magJump = Math.abs(totalMag - rawBaseMag);
          const dx = x - rawBaseline.x;
          const dy = y - rawBaseline.y;
          const dz = z - rawBaseline.z;

          if (magJump < 16) {
            rawBaseline.x = rawBaseline.x * 0.9 + x * 0.1;
            rawBaseline.y = rawBaseline.y * 0.9 + y * 0.1;
            rawBaseline.z = rawBaseline.z * 0.9 + z * 0.1;
            rawBaseMag = rawBaseMag * 0.99 + totalMag * 0.01;
          }

          const detected = isCurrentlyDetected ? magJump > 18 : magJump > 26;
          const strong = magJump >= 70;
          const magnitude = detected ? clamp((magJump - 16) / 140, 0.12, 1) : 0;

          const planarLen = Math.hypot(dx, dy);
          let fx = 0;
          let fy = 0;
          let fz = 0;
          if (detected) {
            if (planarLen > 5) {
              fx = dx / planarLen;
              fy = -dy / planarLen;
            }
            fz = clamp(dz / Math.max(1, magJump), -1, 1);
          }

          updateDetectionState(detected, strong, fx, fy, fz, magnitude, magJump, 'raw-magnetometer');
        });
        magSensor.addEventListener('error', () => {
          rawMagWorking = false;
        });
        magSensor.start();
      } catch {
        rawMagWorking = false;
      }
    }

    const processAbsoluteReading = (absMat, compassAccuracy = null, compassHeadingDeg = null) => {
      if (rawMagWorking || !activeRef.current) return;

      const now = performance.now();
      const elapsed = now - startTime;
      if (elapsed < CALIBRATION_SETTLE_MS) return;

      const hasFreshRelative = latestRelMat && now - latestRelTs < 400;

      if (!calibrationDone) {
        if (hasFreshRelative) {
          const M = mulMat3(absMat, transposeMat3(latestRelMat));
          const instYaw = Math.atan2(M[3] - M[1], M[0] + M[4]);
          yawCalibSin += Math.sin(instYaw);
          yawCalibCos += Math.cos(instYaw);
          yawCalibCount += 1;
        }
        if (!absBaselineMat) absBaselineMat = absMat;
        if (compassHeadingDeg != null && baselineHeading == null) {
          baselineHeading = compassHeadingDeg;
        }

        if (elapsed >= CALIBRATION_TOTAL_MS) {
          if (yawCalibCount > 0) {
            yawOffset = Math.atan2(yawCalibSin / yawCalibCount, yawCalibCos / yawCalibCount);
          }
          absBaselineMat = absMat;
          if (compassHeadingDeg != null) baselineHeading = compassHeadingDeg;
          calibrationDone = true;
          setCalibrating(false);
        }
        return;
      }

      let distortDeg = 0;
      let fx = 0;
      let fy = 0;
      let fz = 0;

      if (hasFreshRelative && yawCalibCount > 0) {
        wasUsingRelative = true;
        const expectedMat = mulMat3(rotZ(yawOffset), latestRelMat);
        const rErr = mulMat3(transposeMat3(expectedMat), absMat);
        const traceNorm = clamp((rErr[0] + rErr[4] + rErr[8] - 1) / 2, -1, 1);
        distortDeg = Math.acos(traceNorm) * RAD2DEG;

        const dx = absMat[3] - expectedMat[3];
        const dy = absMat[4] - expectedMat[4];
        const dz = absMat[5] - expectedMat[5];

        if (compassAccuracy != null && (compassAccuracy < 0 || compassAccuracy > 50)) {
          distortDeg = Math.max(distortDeg, 24);
        }

        if (distortDeg < 4.5) {
          const M = mulMat3(absMat, transposeMat3(latestRelMat));
          const instYaw = Math.atan2(M[3] - M[1], M[0] + M[4]);
          const diff = wrapRad(instYaw - yawOffset);
          yawOffset = wrapRad(yawOffset + diff * 0.008);
        }

        const planar = Math.hypot(dx, dy);
        if (planar > 0.05) {
          fx = dx / planar;
          fy = -dy / planar;
        }
        fz = dz;
      } else {
        // Re-anchor fallback baseline cleanly on 2A->2B transition so normal rotation never false-triggers
        if (wasUsingRelative) {
          wasUsingRelative = false;
          absBaselineMat = absMat;
          if (compassHeadingDeg != null) baselineHeading = compassHeadingDeg;
        }

        const refMat = absBaselineMat || absMat;
        const rErr = mulMat3(transposeMat3(refMat), absMat);
        const traceNorm = clamp((rErr[0] + rErr[4] + rErr[8] - 1) / 2, -1, 1);
        distortDeg = Math.acos(traceNorm) * RAD2DEG;

        if (compassHeadingDeg != null && baselineHeading != null) {
          const headDiff = Math.abs(shortestAngleDiffDeg(compassHeadingDeg, baselineHeading));
          distortDeg = Math.max(distortDeg, headDiff);
        }

        const dx = absMat[3] - refMat[3];
        const dy = absMat[4] - refMat[4];
        const dz = absMat[5] - refMat[5];
        const planar = Math.hypot(dx, dy);
        if (planar > 0.05) {
          fx = dx / planar;
          fy = -dy / planar;
        }
        fz = dz;

        if (linearMagRef.current > 2.2 && distortDeg < 14) {
          absBaselineMat = absMat;
          if (compassHeadingDeg != null) baselineHeading = compassHeadingDeg;
        }
      }

      if (compassHeadingDeg != null && prevCompassHeading != null && linearMagRef.current < 1.8) {
        const step = Math.abs(shortestAngleDiffDeg(compassHeadingDeg, prevCompassHeading));
        if (step > 8) {
          distortDeg = Math.max(distortDeg, step * 1.8);
        }
      }
      if (compassHeadingDeg != null) prevCompassHeading = compassHeadingDeg;

      const enterThreshold = hasFreshRelative ? 8.5 : 14.0;
      const exitThreshold = hasFreshRelative ? 6.0 : 9.5;
      const detected = isCurrentlyDetected ? distortDeg >= exitThreshold : distortDeg >= enterThreshold;
      const strong = detected && distortDeg >= 22.0;
      const magnitude = detected ? clamp((distortDeg - 6) / 48, 0.14, 1) : 0;

      updateDetectionState(
        detected,
        strong,
        detected ? fx : 0,
        detected ? fy : 0,
        detected ? fz : 0,
        magnitude,
        distortDeg,
        hasFreshRelative ? 'differential-compass' : 'absolute-compass'
      );
    };

    const handleRelOrIOSOrientation = (event) => {
      const { alpha, beta, gamma } = event;
      if (alpha == null || beta == null || gamma == null) return;

      const now = performance.now();

      if (typeof event.webkitCompassHeading === 'number' && !Number.isNaN(event.webkitCompassHeading)) {
        if (Math.abs(beta) < 82) {
          latestRelMat = mat3FromEuler(alpha, beta, gamma);
          latestRelTs = now;
        }
        const iosAbsAlpha = (360 - event.webkitCompassHeading) % 360;
        const absMat = mat3FromEuler(iosAbsAlpha, beta, gamma);
        processAbsoluteReading(absMat, event.webkitCompassAccuracy ?? null, event.webkitCompassHeading);
        return;
      }

      if (!event.absolute) {
        latestRelMat = mat3FromEuler(alpha, beta, gamma);
        latestRelTs = now;
      } else {
        const absMat = mat3FromEuler(alpha, beta, gamma);
        processAbsoluteReading(absMat, null, (360 - alpha) % 360);
      }
    };

    const handleAbsoluteOrientation = (event) => {
      const { alpha, beta, gamma } = event;
      if (alpha == null || beta == null || gamma == null) return;
      const absMat = mat3FromEuler(alpha, beta, gamma);
      processAbsoluteReading(absMat, null, (360 - alpha) % 360);
    };

    window.addEventListener('deviceorientation', handleRelOrIOSOrientation, true);
    window.addEventListener('deviceorientationabsolute', handleAbsoluteOrientation, true);

    const calibTimeout = setTimeout(() => {
      if (!calibrationDone) {
        calibrationDone = true;
        setCalibrating(false);
      }
    }, CALIBRATION_TOTAL_MS + 400);

    return () => {
      clearTimeout(calibTimeout);
      window.removeEventListener('deviceorientation', handleRelOrIOSOrientation, true);
      window.removeEventListener('deviceorientationabsolute', handleAbsoluteOrientation, true);
      if (magSensor) {
        try {
          magSensor.stop();
        } catch {
          // Ignore stop errors
        }
      }
    };
  }, [active, permissionGranted]);

  useEffect(() => {
    return () => {
      if (notifTimerRef.current) clearTimeout(notifTimerRef.current);
    };
  }, []);

  return {
    active,
    calibrating,
    magnetDetected,
    strongMagnet,
    remainingSeconds,
    needsPermission,
    permissionGranted,
    permissionDenied,
    grantPermission,
    notification,
    forceRef,
    turnOff,
  };
};
