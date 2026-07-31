/* =========================================================================
   SKYLINE — LOGIN PAGE SCRIPT
   -------------------------------------------------------------------------
   Table of contents:
     1. Config & DOM references
     2. Small utilities (color lerp, clamp, windows, JWT decode)
     3. Sky phase data + master day/night cycle (Anime.js driven)
     4. Stars
     5. Clouds
     6. Birds
     7. Fireflies
     8. Skyline trees (procedural)
     9. Login card entrance + floating animation
    10. Google button interactions (hover / ripple)
    11. Google Identity Services (REAL auth — see comments)
    12. Bootstrap
   ========================================================================= */

(() => {
  "use strict";

  /* -----------------------------------------------------------------------
     1. CONFIG & DOM REFERENCES
  ----------------------------------------------------------------------- */

  /**
   * === GOOGLE CLIENT ID — PUT YOUR REAL VALUE HERE ===
   *
   * How to obtain it:
   *   1. Go to https://console.cloud.google.com/
   *   2. Create (or select) a project.
   *   3. Navigate to "APIs & Services" → "Credentials".
   *   4. Click "Create Credentials" → "OAuth client ID".
   *   5. Choose Application type = "Web application".
   *   6. Under "Authorized JavaScript origins", add the exact origin you
   *      serve this page from, e.g.:
   *        http://localhost:5500        (VS Code Live Server default)
   *        https://yourdomain.com
   *   7. Save — Google gives you a Client ID that looks like:
   *        1234567890-abc123def456.apps.googleusercontent.com
   *   8. Paste it below, replacing the placeholder string.
   *
   * Without a valid, correctly-configured Client ID, Google Identity
   * Services will fail to initialize (check the browser console).
   */
  const GOOGLE_CLIENT_ID = "993084189380-k9rqnosco2bj8htsa6rj4jidct6chr5d.apps.googleusercontent.com";

  const dom = {
    ariaLive: document.getElementById("ariaLiveRegion"),

    skyGradient: document.getElementById("skyGradient"),
    starField: document.getElementById("starField"),
    sunWrapper: document.getElementById("sunWrapper"),
    sunRays: document.getElementById("sunRays"),
    moonWrapper: document.getElementById("moonWrapper"),
    cloudLayerFar: document.getElementById("cloudLayerFar"),
    cloudLayerNear: document.getElementById("cloudLayerNear"),
    birdLayer: document.getElementById("birdLayer"),
    fireflyLayer: document.getElementById("fireflyLayer"),
    skyStage: document.getElementById("skyStage"),
    mountainsFar: document.getElementById("mountainsFar"),
    mountainsNear: document.getElementById("mountainsNear"),
    treeLine: document.getElementById("treeLine"),
    phaseLabel: document.getElementById("phaseIndicatorLabel"),

    loginCard: document.getElementById("loginCard"),
    signInView: document.getElementById("signInView"),
    profileView: document.getElementById("profileView"),
    googleSignInButton: document.getElementById("googleSignInButton"),
    googleButtonMount: document.getElementById("googleButtonMount"),
    profileAvatar: document.getElementById("profileAvatar"),
    profileName: document.getElementById("profileName"),
    profileEmail: document.getElementById("profileEmail"),
    signOutButton: document.getElementById("signOutButton"),
  };

  // Respect the user's OS-level motion preference. When true, we skip the
  // purely decorative, high-frequency loops (twinkle, cloud drift, birds,
  // card float) but keep the slow, low-frequency day/night cycle running.
  const prefersReducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
  ).matches;


  /* -----------------------------------------------------------------------
     2. SMALL UTILITIES
  ----------------------------------------------------------------------- */

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  /** Converts "#rrggbb" to an [r,g,b] array. */
  function hexToRgb(hex) {
    const parsed = hex.replace("#", "");
    const num = parseInt(parsed, 16);
    return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
  }

  /** Linearly interpolates between two hex colors, f in [0,1]. */
  function lerpColor(hexA, hexB, f) {
    const a = hexToRgb(hexA);
    const b = hexToRgb(hexB);
    const r = Math.round(a[0] + (b[0] - a[0]) * f);
    const g = Math.round(a[1] + (b[1] - a[1]) * f);
    const bl = Math.round(a[2] + (b[2] - a[2]) * f);
    return `rgb(${r}, ${g}, ${bl})`;
  }

  /** Linearly interpolates a plain number. */
  function lerp(a, b, f) {
    return a + (b - a) * f;
  }

  /**
   * Computes progress (0..1) through a "window" of the cycle defined by
   * [riseT, setT]. Supports windows that wrap past 1.0 (e.g. a moon that
   * rises at 0.78 and sets at 1.03, i.e. 0.03 into the next loop).
   * Returns null when the given time `t` is outside the window.
   */
  function windowProgress(t, riseT, setT) {
    let tt = t;
    if (setT > 1 && t < setT - 1) tt = t + 1;
    if (tt < riseT || tt > setT) return null;
    return (tt - riseT) / (setT - riseT);
  }

  /** Fades in/out at the first & last `edge` fraction of a 0..1 window. */
  function edgeFade(p, edge = 0.08) {
    if (p < edge) return p / edge;
    if (p > 1 - edge) return (1 - p) / edge;
    return 1;
  }

  const randomBetween = (min, max) => min + Math.random() * (max - min);


  /* -----------------------------------------------------------------------
     3. SKY PHASE DATA + MASTER DAY/NIGHT CYCLE
     -----------------------------------------------------------------------
     Four keyframes spaced evenly across the 60-second loop:
       t = 0.00  → Morning
       t = 0.25  → Noon
       t = 0.50  → Evening
       t = 0.75  → Night
       t = 1.00  → (wraps back to Morning)
     Every visual property (gradient stops, mountains, trees, cloud tint,
     star opacity) is stored per-phase and interpolated frame by frame.
  ----------------------------------------------------------------------- */

  const SKY_PHASES = [
    {
      name: "Morning",
      t: 0,
      stops: ["#fde3b0", "#f6a58a", "#8fd0ec"],
      mountainFar: "#cfa9d6",
      mountainNear: "#93789f",
      tree: "#2d2438",
      cloud: "rgba(255, 244, 230, 0.92)",
      cloudOpacity: 0.85,
      starOpacity: 0,
    },
    {
      name: "Noon",
      t: 0.25,
      stops: ["#8fcdf3", "#bfe6f7", "#eef9ff"],
      mountainFar: "#a7c1d6",
      mountainNear: "#61829c",
      tree: "#1d2b34",
      cloud: "rgba(255, 255, 255, 0.95)",
      cloudOpacity: 0.95,
      starOpacity: 0,
    },
    {
      name: "Evening",
      t: 0.5,
      stops: ["#33296b", "#a2507d", "#ff8a5f"],
      mountainFar: "#7d5c8a",
      mountainNear: "#4a3653",
      tree: "#1a1224",
      cloud: "rgba(255, 205, 190, 0.8)",
      cloudOpacity: 0.7,
      starOpacity: 0.15,
    },
    {
      name: "Night",
      t: 0.75,
      stops: ["#03040f", "#0b1330", "#1c2c4e"],
      mountainFar: "#20233c",
      mountainNear: "#13152a",
      tree: "#05060c",
      cloud: "rgba(190, 200, 226, 0.32)",
      cloudOpacity: 0.35,
      starOpacity: 1,
    },
  ];

  /** Finds the two surrounding keyframes for time t and the local blend f. */
  function getSurroundingPhases(t) {
    const count = SKY_PHASES.length;
    const scaled = t * count;
    const index = Math.floor(scaled) % count;
    const nextIndex = (index + 1) % count;
    const localF = scaled - Math.floor(scaled);
    return { from: SKY_PHASES[index], to: SKY_PHASES[nextIndex], f: localF };
  }

  /** Interpolates every sky property for a given time t (0..1). */
  function computeSkyState(t) {
    const { from, to, f } = getSurroundingPhases(t);
    return {
      name: f < 0.5 ? from.name : to.name,
      stops: from.stops.map((c, i) => lerpColor(c, to.stops[i], f)),
      mountainFar: lerpColor(from.mountainFar, to.mountainFar, f),
      mountainNear: lerpColor(from.mountainNear, to.mountainNear, f),
      tree: lerpColor(from.tree, to.tree, f),
      cloud: lerpColor(
        from.cloud.match(/[\d.]+/g).slice(0, 3).map(Number).reduce((s, v) => s, "#000000") || "#ffffff",
        "#ffffff",
        0
      ),
      cloudOpacity: lerp(from.cloudOpacity, to.cloudOpacity, f),
      starOpacity: lerp(from.starOpacity, to.starOpacity, f),
    };
  }

  // Cloud colors above are rgba() strings (needed for alpha), so they're
  // blended separately with a small rgba-aware lerp instead of lerpColor
  // (which only understands hex). This keeps computeSkyState() simple.
  function lerpRgba(rgbaA, rgbaB, f) {
    const parse = (s) => s.match(/[\d.]+/g).map(Number);
    const a = parse(rgbaA);
    const b = parse(rgbaB);
    const r = Math.round(lerp(a[0], b[0], f));
    const g = Math.round(lerp(a[1], b[1], f));
    const bl = Math.round(lerp(a[2], b[2], f));
    const alpha = lerp(a[3], b[3], f);
    return `rgba(${r}, ${g}, ${bl}, ${alpha.toFixed(2)})`;
  }

  const SUN_RISE = 0.0;
  const SUN_SET = 0.78;
  const MOON_RISE = 0.75;
  const MOON_SET = 1.03; // wraps past the loop boundary

  /** Positions a celestial wrapper along a gentle arc across the sky. */
  function positionCelestialBody(wrapperEl, progress, opacity) {
    const leftPercent = 8 + progress * 84;
    const angle = progress * Math.PI;
    const topPercent = 74 - Math.sin(angle) * 58;
    wrapperEl.style.left = `${leftPercent}%`;
    wrapperEl.style.top = `${topPercent}%`;
    wrapperEl.style.opacity = opacity;
  }

  /**
   * Applies one animation frame of the sky to the DOM. Called continuously
   * from the master Anime.js instance's `update` callback below — this is
   * what makes the whole day/night cycle "Anime.js driven" rather than a
   * plain setInterval.
   */
  function applySkyFrame(t) {
    const { from, to, f } = getSurroundingPhases(t);

    // --- Gradient sky ---
    const stops = from.stops.map((c, i) => lerpColor(c, to.stops[i], f));
    dom.skyGradient.style.backgroundImage = `linear-gradient(180deg, ${stops[0]} 0%, ${stops[1]} 55%, ${stops[2]} 100%)`;

    // --- Mountains & trees (via CSS custom properties on the stage) ---
    const mountainFar = lerpColor(from.mountainFar, to.mountainFar, f);
    const mountainNear = lerpColor(from.mountainNear, to.mountainNear, f);
    const treeColor = lerpColor(from.tree, to.tree, f);
    dom.skyStage.style.setProperty("--mountain-far-color", mountainFar);
    dom.skyStage.style.setProperty("--mountain-near-color", mountainNear);
    dom.skyStage.style.setProperty("--tree-color", treeColor);

    // --- Clouds tint & opacity ---
    const cloudColor = lerpRgba(from.cloud, to.cloud, f);
    const cloudOpacity = lerp(from.cloudOpacity, to.cloudOpacity, f);
    dom.skyStage.style.setProperty("--cloud-color", cloudColor);
    dom.skyStage.style.setProperty("--cloud-opacity", cloudOpacity.toFixed(2));

    // --- Stars & fireflies (both night-only) ---
    const starOpacity = lerp(from.starOpacity, to.starOpacity, f);
    dom.starField.style.opacity = starOpacity;
    dom.fireflyLayer.style.opacity = clamp(starOpacity * 1.1, 0, 1);

    // --- Sun arc ---
    const sunP = windowProgress(t, SUN_RISE, SUN_SET);
    if (sunP === null) {
      dom.sunWrapper.style.opacity = 0;
    } else {
      positionCelestialBody(dom.sunWrapper, sunP, edgeFade(sunP));
      // Sun rays rotate slowly and continuously across the whole day.
      dom.sunRays.style.transform = `rotate(${t * 360 * 2}deg)`;
    }

    // --- Moon arc ---
    const moonP = windowProgress(t, MOON_RISE, MOON_SET);
    if (moonP === null) {
      dom.moonWrapper.style.opacity = 0;
    } else {
      positionCelestialBody(dom.moonWrapper, moonP, edgeFade(moonP));
    }

    // --- Phase label (for the on-screen indicator + screen readers) ---
    const currentName = f < 0.5 ? from.name : to.name;
    if (dom.phaseLabel.textContent !== currentName) {
      dom.phaseLabel.textContent = currentName;
      announce(`Sky phase: ${currentName}`);
    }
  }

  /**
   * The master clock: one Anime.js tween with duration 60000ms (1 minute),
   * linear easing, looping forever. Its only job is to drive `progress`
   * from 0 → 100 continuously; `applySkyFrame` turns that into visuals.
   */
  function startDayNightCycle() {
    anime({
      targets: { p: 0 },
      p: 100,
      duration: 60000, // one full day/night cycle per minute, as specified
      easing: "linear",
      loop: true,
      update(anim) {
        const t = anim.animations[0].currentValue / 100;
        applySkyFrame(Number(t));
      },
    });
  }


  /* -----------------------------------------------------------------------
     4. STARS
  ----------------------------------------------------------------------- */

  function createStars(count = 90) {
    const fragment = document.createDocumentFragment();
    const stars = [];

    for (let i = 0; i < count; i += 1) {
      const star = document.createElement("span");
      star.className = "star";
      const top = randomBetween(0, 62); // keep stars in the upper sky
      const left = randomBetween(0, 100);
      const size = randomBetween(1, 2.6);
      star.style.top = `${top}%`;
      star.style.left = `${left}%`;
      star.style.width = `${size}px`;
      star.style.height = `${size}px`;
      fragment.appendChild(star);
      stars.push(star);
    }
    dom.starField.appendChild(fragment);

    if (prefersReducedMotion) {
      stars.forEach((s) => (s.style.opacity = "0.85"));
      return;
    }

    // Continuous, randomized twinkle: each star fades between low and full
    // brightness on its own staggered, randomized timing.
    anime({
      targets: stars,
      opacity: [
        { value: 0.15, duration: 0 },
        { value: 1, duration: () => randomBetween(900, 2200) },
        { value: 0.25, duration: () => randomBetween(900, 2200) },
      ],
      delay: anime.stagger(40, { from: "random" }),
      loop: true,
      easing: "easeInOutSine",
    });
  }


  /* -----------------------------------------------------------------------
     5. CLOUDS
  ----------------------------------------------------------------------- */

  function createCloudLayer(layerEl, { count, minTop, maxTop, minScale, maxScale, minDuration, maxDuration }) {
    for (let i = 0; i < count; i += 1) {
      const cloud = document.createElement("div");
      cloud.className = "cloud";
      const top = randomBetween(minTop, maxTop);
      const scale = randomBetween(minScale, maxScale);
      const startLeft = randomBetween(-40, 100);
      cloud.style.top = `${top}%`;
      cloud.style.left = `${startLeft}%`;
      cloud.style.transform = `scale(${scale})`;
      layerEl.appendChild(cloud);

      if (prefersReducedMotion) continue; // static clouds, no drift

      const duration = randomBetween(minDuration, maxDuration);
      const travel = window.innerWidth + 400;

      anime({
        targets: cloud,
        translateX: [
          { value: -250 },
          { value: travel },
        ],
        duration,
        easing: "linear",
        loop: true,
      });
    }
  }

  function createClouds() {
    // Distant, smaller, slower-moving clouds.
    createCloudLayer(dom.cloudLayerFar, {
      count: 4,
      minTop: 8,
      maxTop: 28,
      minScale: 0.6,
      maxScale: 0.9,
      minDuration: 55000,
      maxDuration: 80000,
    });

    // Nearer, larger, slightly faster clouds.
    createCloudLayer(dom.cloudLayerNear, {
      count: 3,
      minTop: 15,
      maxTop: 38,
      minScale: 1,
      maxScale: 1.4,
      minDuration: 38000,
      maxDuration: 60000,
    });
  }


  /* -----------------------------------------------------------------------
     6. BIRDS — occasional flights across the sky
  ----------------------------------------------------------------------- */

  function spawnBird() {
    const bird = document.createElement("div");
    bird.className = "bird";
    const top = randomBetween(10, 42);
    const flipped = Math.random() > 0.5;
    bird.style.top = `${top}%`;
    bird.style.left = flipped ? "104%" : "-6%";
    dom.birdLayer.appendChild(bird);

    const duration = randomBetween(9000, 15000);
    const distance = window.innerWidth * (flipped ? -1.15 : 1.15);

    anime({
      targets: bird,
      translateX: distance,
      translateY: [
        { value: -18, duration: duration * 0.25, easing: "easeInOutSine" },
        { value: 10, duration: duration * 0.25, easing: "easeInOutSine" },
        { value: -14, duration: duration * 0.25, easing: "easeInOutSine" },
        { value: 0, duration: duration * 0.25, easing: "easeInOutSine" },
      ],
      opacity: [
        { value: 0.85, duration: duration * 0.08 },
        { value: 0.85, duration: duration * 0.84 },
        { value: 0, duration: duration * 0.08 },
      ],
      duration,
      easing: "linear",
      complete() {
        bird.remove();
      },
    });
  }

  function scheduleBirds() {
    if (prefersReducedMotion) return; // skip incidental motion entirely

    const scheduleNext = () => {
      const delay = randomBetween(7000, 16000);
      setTimeout(() => {
        spawnBird();
        // Occasionally send a second bird shortly after, for a small flock feel.
        if (Math.random() > 0.6) {
          setTimeout(spawnBird, randomBetween(600, 1800));
        }
        scheduleNext();
      }, delay);
    };
    scheduleNext();
  }


  /* -----------------------------------------------------------------------
     7. FIREFLIES — near the bottom, only visible/glowing at night
  ----------------------------------------------------------------------- */

  function createFireflies(count = 14) {
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < count; i += 1) {
      const firefly = document.createElement("span");
      firefly.className = "firefly";
      firefly.style.left = `${randomBetween(4, 96)}%`;
      firefly.style.bottom = `${randomBetween(2, 22)}%`;
      firefly.style.setProperty("--firefly-delay", `${randomBetween(0, 2.6)}s`);
      fragment.appendChild(firefly);
    }
    dom.fireflyLayer.appendChild(fragment);
    // Note: the pulsing itself is a small CSS @keyframes loop (see style.css);
    // overall layer opacity (day vs. night) is driven by applySkyFrame().
  }


  /* -----------------------------------------------------------------------
     8. SKYLINE TREES — procedurally generated silhouette row
  ----------------------------------------------------------------------- */

  function createTreeLine() {
    const svgNS = "http://www.w3.org/2000/svg";
    const treeCount = 26;
    const baseline = 300; // matches the viewBox height area near the bottom

    for (let i = 0; i < treeCount; i += 1) {
      const x = (1600 / treeCount) * i + randomBetween(-10, 10);
      const height = randomBetween(30, 70);
      const width = height * 0.55;

      const tree = document.createElementNS(svgNS, "polygon");
      const points = [
        `${x},${baseline}`,
        `${x + width / 2},${baseline - height}`,
        `${x + width},${baseline}`,
      ].join(" ");
      tree.setAttribute("points", points);
      dom.treeLine.appendChild(tree);
    }
  }


  /* -----------------------------------------------------------------------
     9. LOGIN CARD — entrance + gentle floating loop
  ----------------------------------------------------------------------- */

  function animateCardEntrance() {
    anime({
      targets: dom.loginCard,
      opacity: [0, 1],
      translateY: [28, 0],
      scale: [0.96, 1],
      duration: 900,
      easing: "easeOutExpo",
      complete: startCardFloating,
    });
  }

  function startCardFloating() {
    if (prefersReducedMotion) return; // keep the card still

    anime({
      targets: dom.loginCard,
      translateY: [-8, 8],
      duration: 5200,
      direction: "alternate",
      loop: true,
      easing: "easeInOutSine",
    });
  }


  /* -----------------------------------------------------------------------
     10. GOOGLE BUTTON — hover scale + ripple click feedback
  ----------------------------------------------------------------------- */

  function setUpButtonInteractions() {
    const button = dom.googleSignInButton;
    const ripple = button.querySelector(".google-btn__ripple");

    button.addEventListener("mouseenter", () => {
      anime({
        targets: button,
        scale: 1.03,
        duration: 220,
        easing: "easeOutQuad",
      });
    });

    button.addEventListener("mouseleave", () => {
      anime({ targets: button, scale: 1, duration: 220, easing: "easeOutQuad" });
    });

    button.addEventListener("mousedown", (event) => {
      const rect = button.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      ripple.style.left = `${x}px`;
      ripple.style.top = `${y}px`;

      anime({
        targets: ripple,
        scale: [0, 26],
        opacity: [0.55, 0],
        duration: 650,
        easing: "easeOutExpo",
      });

      anime({
        targets: button,
        scale: 0.97,
        duration: 120,
        direction: "alternate",
        easing: "easeOutQuad",
      });
    });

    // Keyboard users triggering the button with Enter/Space should get the
    // same ripple feedback, centered on the button.
    button.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        ripple.style.left = "50%";
        ripple.style.top = "50%";
        anime({
          targets: ripple,
          scale: [0, 26],
          opacity: [0.55, 0],
          duration: 650,
          easing: "easeOutExpo",
        });
      }
    });

    button.addEventListener("click", handleSignInButtonClick);
  }


  /* -----------------------------------------------------------------------
     11. GOOGLE IDENTITY SERVICES — REAL AUTHENTICATION
     -----------------------------------------------------------------------
     This section integrates Google's actual Identity Services SDK
     (loaded in index.html via <script src="https://accounts.google.com/
     gsi/client">). No credentials are faked or simulated anywhere here.

     Flow:
       1. `google.accounts.id.initialize()` registers our Client ID and a
          callback that receives a real, signed Google ID token (JWT) once
          a user authenticates.
       2. We also render Google's own official button into the hidden
          `#googleButtonMount` element — this is a fully-functional,
          accessible fallback. Google's terms require their button (or
          One Tap) to be genuinely present; we keep it visually subtle
          and reveal it if One Tap can't be shown (see below).
       3. Our custom, on-brand button's click handler calls
          `google.accounts.id.prompt()`, which triggers Google's real
          "One Tap" sign-in flow — a legitimate, Google-provided UI, just
          launched from our own styled control instead of their default
          button.
       4. If One Tap is dismissed/blocked by the browser (some browsers
          restrict third-party prompts), we reveal the official rendered
          button so the user always has a real, working way to sign in.
  ----------------------------------------------------------------------- */

  let googleReady = false;

  /** Polls until the Google Identity Services script has finished loading. */
  function waitForGoogleIdentity(callback, attemptsLeft = 100) {
    if (window.google && window.google.accounts && window.google.accounts.id) {
      callback();
      return;
    }
    if (attemptsLeft <= 0) {
      console.warn(
        "Google Identity Services did not load. Check your network " +
          "connection and that accounts.google.com is reachable."
      );
      return;
    }
    setTimeout(() => waitForGoogleIdentity(callback, attemptsLeft - 1), 100);
  }

  function initializeGoogleAuth() {
    waitForGoogleIdentity(() => {
      if (GOOGLE_CLIENT_ID.startsWith("YOUR_GOOGLE_CLIENT_ID")) {
        console.warn(
          "[Skyline] Set GOOGLE_CLIENT_ID at the top of script.js with " +
            "your real OAuth Client ID from Google Cloud Console before " +
            "sign-in will work."
        );
      }

      google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: handleCredentialResponse,
        auto_select: false,
        cancel_on_tap_outside: true,
      });

      // Render Google's real, official button into our (visually subtle)
      // mount point — a guaranteed-working fallback entry point.
      google.accounts.id.renderButton(dom.googleButtonMount, {
        type: "standard",
        theme: "filled_blue",
        size: "large",
        shape: "pill",
        text: "continue_with",
        width: 300,
      });

      googleReady = true;
    });
  }

  function handleSignInButtonClick() {
    if (!googleReady) {
      console.warn("Google Identity Services isn't ready yet — try again in a moment.");
      return;
    }

    // Launch the real Google One Tap / Sign-in flow.
    google.accounts.id.prompt((notification) => {
      const blocked =
        notification.isNotDisplayed?.() || notification.isSkippedMoment?.();
      if (blocked) {
        // One Tap couldn't appear (e.g. suppressed by the browser or
        // recently dismissed) — reveal the official fallback button so
        // the user still has a guaranteed, real way to authenticate.
        revealFallbackGoogleButton();
      }
    });
  }

  function revealFallbackGoogleButton() {
    anime({
      targets: dom.googleButtonMount,
      opacity: [0.01, 1],
      duration: 400,
      easing: "easeOutQuad",
    });
    dom.googleButtonMount.style.pointerEvents = "auto";
    announce("Sign-in options revealed below the button.");
  }

  /**
   * Decodes a JWT's payload segment client-side, purely so we can greet
   * the user by name/picture immediately.
   *
   * IMPORTANT (production note): this decode is NOT a security check.
   * A real backend must verify the token's signature (e.g. via Google's
   * public keys or the `google-auth-library`) before trusting any claim
   * inside it for authentication/authorization decisions.
   */
  function decodeJwtPayload(token) {
    const base64Url = token.split(".")[1];
    const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
    const json = decodeURIComponent(
      atob(base64)
        .split("")
        .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
        .join("")
    );
    return JSON.parse(json);
  }

  /** Called by Google Identity Services once sign-in succeeds. */
  function handleCredentialResponse(response) {
    let profile;
    try {
      profile = decodeJwtPayload(response.credential);
    } catch (error) {
      console.error("Failed to decode Google credential:", error);
      return;
    }
    showProfile({
      name: profile.name || profile.given_name || "there",
      email: profile.email || "",
      picture: profile.picture || "",
    });
  }

  function showProfile({ name, email, picture }) {
    // Fade the sign-in view out, then swap to the profile view.
    anime({
      targets: dom.signInView,
      opacity: [1, 0],
      translateY: [0, -12],
      duration: 300,
      easing: "easeInQuad",
      complete() {
        dom.signInView.hidden = true;

        dom.profileAvatar.src = picture;
        dom.profileAvatar.alt = `${name}'s profile picture`;
        dom.profileName.textContent = name;
        dom.profileEmail.textContent = email;

        dom.profileView.hidden = false;
        anime({
          targets: dom.profileView,
          opacity: [0, 1],
          translateY: [16, 0],
          scale: [0.94, 1],
          duration: 500,
          easing: "easeOutBack",
        });

        // A little celebratory pop on the avatar ring.
        anime({
          targets: ".profile-avatar-ring",
          scale: [0.7, 1],
          duration: 600,
          delay: 120,
          easing: "easeOutElastic(1, 0.6)",
        });
      },
    });

    announce(`Welcome, ${name}. You're signed in.`);
  }

  function handleSignOut() {
    if (window.google && window.google.accounts && window.google.accounts.id) {
      google.accounts.id.disableAutoSelect();
    }

    anime({
      targets: dom.profileView,
      opacity: [1, 0],
      translateY: [0, 12],
      duration: 280,
      easing: "easeInQuad",
      complete() {
        dom.profileView.hidden = true;
        dom.signInView.hidden = false;
        anime({
          targets: dom.signInView,
          opacity: [0, 1],
          translateY: [-12, 0],
          duration: 400,
          easing: "easeOutQuad",
        });
      },
    });

    announce("Signed out.");
  }


  /* -----------------------------------------------------------------------
     Accessibility: announce important state changes politely.
  ----------------------------------------------------------------------- */
  let announceTimeout = null;
  function announce(message) {
    // Clearing then re-setting text ensures repeated identical messages
    // are still announced by screen readers.
    dom.ariaLive.textContent = "";
    clearTimeout(announceTimeout);
    announceTimeout = setTimeout(() => {
      dom.ariaLive.textContent = message;
    }, 50);
  }


  /* -----------------------------------------------------------------------
     12. BOOTSTRAP
  ----------------------------------------------------------------------- */
  function init() {
    createStars();
    createClouds();
    createFireflies();
    createTreeLine();
    scheduleBirds();

    startDayNightCycle();
    animateCardEntrance();

    setUpButtonInteractions();
    dom.signOutButton.addEventListener("click", handleSignOut);

    initializeGoogleAuth();
  }

  document.addEventListener("DOMContentLoaded", init);
})();