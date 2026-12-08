/**
 * NMKRV College (Autonomous) Chatbot — Conversational Engine & State Machine
 * Features:
 * - Levenshtein Distance & Token Jaccard Fuzzy Matching Algorithm
 * - Contextual Multi-turn State Machine with Breadcrumb Trails & Full Backtracking
 * - Dual-Write Telemetry Bridge
 * - 120s Inactivity Nudge Engine
 * - LocalStorage Session Persistence
 */

(function () {
  'use strict';

  // ─── Constants & State ───────────────────────────────────────
  const STORAGE_KEY = 'nmkrv_chatbot_session_v1';
  const UI_SCHEMA_VERSION = 'nmkrv_garuda_designC_v1';
  const SESSION_TTL_MS = 1800000; // 30 minutes rolling expiry
  const SCALE_STORAGE_KEY = 'nmkrv_garuda_scale';
  const GREETING_DISMISSED_KEY = 'nmkrv_greeting_dismissed';
  const INACTIVITY_TIMEOUT = 120000; // 120 seconds
  const DEFAULT_STATUS_TEXT = 'Autonomous Since 2005 | Jayanagar';
  let isOpen = false;
  let isTyping = false;
  let currentFlowId = 'welcome';
  let welcomePromptDismissed = false;
  let inactivityTimer = null;
  let telemetry = null;

  // Multi-Level Backtracking Navigation History
  let navHistory = [];
  let currentViewState = {
    type: 'flow',
    flowId: 'welcome',
    searchQuery: null,
    resolution: null,
    title: 'Main Menu'
  };

  // DOM Elements
  let botRootEl, triggerBtn, chatWindow, chatMessages, chatInput, sendBtn, actionsContainer, typingIndicator, welcomePrompt;
  let garudaHero, garudaHeroFig, garudaHeroImg, garudaHeroBadge, headerAvatarBtn, headerStatusText, garudaCheer, headerGarudaAv;
  let fabBadge, typingAvImg, typingLabel, garudaSizeBtn;
  let garudaPeekTimer = null, garudaSwoopTimer = null, garudaTypTimer = null, garudaCheerTimer = null, garudaScaleStatusTimer = null;
  let currentGarudaScale = 1.0;
  let garudaCheerIdx = 0;
  const GARUDA_SIZE_PRESETS = [
    { label: 'S', scale: 0.86, name: 'Compact' },
    { label: 'M', scale: 1.0, name: 'Auto Default' },
    { label: 'L', scale: 1.2, name: 'Large' },
    { label: 'XL', scale: 1.38, name: 'Extra Large' }
  ];
  const GARUDA_CHEERS = [
    'Go NMKRV! 🦅',
    'DST-FIST ₹1.1 Cr Pride! 🔬',
    'DISHA Career Success! 🏆',
    '116+ Verified Faculty! 👩‍🏫'
  ];

  const prefersReducedMotionQuery = () =>
    typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: no-preference)').matches;

  function isPageBuilderActive() {
    if (typeof document === 'undefined' || typeof window === 'undefined') return false;
    const bodyCls = document.body ? document.body.className : '';
    const htmlCls = document.documentElement ? document.documentElement.className : '';
    const cls = `${bodyCls} ${htmlCls}`;
    if (/\b(elementor-editor-active|et-fb|fl-builder-edit|bricks-builder)\b/i.test(cls)) return true;
    return /[?&](elementor-preview|et_fb|fl_builder|bricks=run)\b/i.test(window.location.search || '');
  }

  // Helper to resolve logo & Garuda asset paths (WordPress subpage-safe)
  const getLogoUrl = () => {
    return (window.ssmrvChatbotSettings && window.ssmrvChatbotSettings.logoUrl)
      ? window.ssmrvChatbotSettings.logoUrl
      : 'assets/logo.png';
  };

  const getRvLogoUrl = () => {
    return (window.ssmrvChatbotSettings && window.ssmrvChatbotSettings.rvLogoUrl)
      ? window.ssmrvChatbotSettings.rvLogoUrl
      : 'assets/rv-logo.png';
  };

  const getGarudaBaseUrl = () => {
    const pluginUrl = (window.ssmrvChatbotSettings && window.ssmrvChatbotSettings.pluginUrl) || '';
    return pluginUrl ? pluginUrl.replace(/\/?$/, '/') + 'assets/garuda/' : 'assets/garuda/';
  };

  // ─── Initialize Engine ──────────────────────────────────────
  function init() {
    if (isPageBuilderActive()) return;

    // Initialize Telemetry
    if (window.SSMRVTelemetry) {
      telemetry = new window.SSMRVTelemetry();
    }

    // Build DOM structure (reusing pre-rendered WP root if present)
    ensureChatMarkup();

    // Cache DOM references
    botRootEl = document.getElementById('ssmrv-chatbot-root') || document.querySelector('.ssmrv-chatbot-widget');
    triggerBtn = document.getElementById('ssmrvTrigger');
    chatWindow = document.getElementById('ssmrvChatWindow');
    chatMessages = document.getElementById('ssmrvMessages');
    chatInput = document.getElementById('ssmrvInput');
    sendBtn = document.getElementById('ssmrvSend');
    actionsContainer = document.getElementById('ssmrvActions');
    typingIndicator = document.getElementById('ssmrvTyping');
    welcomePrompt = document.getElementById('ssmrvWelcomePrompt');
    garudaHero = document.getElementById('ssmrvGarudaHero');
    garudaHeroFig = document.getElementById('ssmrvGarudaHeroFigure');
    garudaHeroImg = document.getElementById('ssmrvGarudaHeroImg');
    garudaHeroBadge = document.querySelector('.ssmrv-garuda-hero-badge');
    headerAvatarBtn = document.getElementById('ssmrvHeaderAvatarBtn');
    headerStatusText = document.getElementById('ssmrvHeaderStatusText');
    garudaCheer = document.getElementById('ssmrvGarudaCheerBubble');
    headerGarudaAv = document.getElementById('ssmrvHeaderGarudaAvatar');
    fabBadge = document.getElementById('ssmrvFabBadge');
    typingAvImg = document.getElementById('ssmrvTypingAvatarImg');
    typingLabel = document.getElementById('ssmrvTypingLabel');
    garudaSizeBtn = document.getElementById('ssmrvGarudaSizeBtn');

    // Attach Event Listeners
    attachEvents();
    initGarudaExperience();

    // Restore scale & preload Maroon Varsity Garuda poses
    try {
      const savedScale = localStorage.getItem(SCALE_STORAGE_KEY);
      applyGarudaScale(savedScale ? parseFloat(savedScale) : 1.0, { skipSave: true });
      if (localStorage.getItem(GREETING_DISMISSED_KEY) === '1') {
        welcomePromptDismissed = true;
      }
    } catch (e) {}

    const gBase = getGarudaBaseUrl();
    ['welcome', 'thinking', 'laptop', 'thumbsup', 'peek'].forEach(p => {
      const im = new Image();
      im.src = `${gBase}maroon-${p}.png`;
    });

    // Restore or start fresh with Design C Spotlight Bento + initial Welcome message
    const restored = loadState();
    if (!restored) {
      showGarudaHero();
      navigateTo('welcome', false, false);
      if (!welcomePromptDismissed && welcomePrompt) {
        setTimeout(() => {
          if (!isOpen && welcomePrompt && !welcomePromptDismissed) {
            welcomePrompt.classList.remove('is-hidden');
            welcomePrompt.style.display = 'inline-flex';
          }
        }, 1200);
      }
    } else if (welcomePrompt) {
      welcomePrompt.classList.add('is-hidden');
      welcomePrompt.style.display = 'none';
    }
  }

  // ─── Inject Widget Markup ────────────────────────────────────
  function ensureChatMarkup() {
    if (document.getElementById('ssmrvChatWindow')) return;

    const rvLogoSrc = getRvLogoUrl();
    const garudaBase = getGarudaBaseUrl();

    const widgetHtml = `
      <!-- Floating Greeting Pill -->
      <div class="ssmrv-welcome-prompt ssmrv-fab-greeting is-hidden" id="ssmrvWelcomePrompt" role="status" style="display:none;">
        <span class="ssmrv-fab-greeting-text">🦅 Ask about B.Sc, BCA, M.Sc Data Science &amp; DISHA!</span>
        <button type="button" class="ssmrv-welcome-close" id="ssmrvPromptClose" title="Dismiss" aria-label="Dismiss greeting">&times;</button>
      </div>

      <!-- Circular Garuda Mascot FAB Launcher -->
      <button type="button" class="ssmrv-chat-trigger nmkrv-circular-fab" id="ssmrvTrigger" title="Chat with Garuda — NMKRV Assistant" aria-label="Open NMKRV chatbot" aria-expanded="false">
        <img src="${garudaBase}maroon-peek.png" alt="" aria-hidden="true" class="nmkrv-fab-peek-img">
        <span class="nmkrv-fab-inner">
          <img src="${garudaBase}av-maroon-welcome.png" alt="Garuda Mascot" class="nmkrv-fab-avatar" id="ssmrvSidekickImg" onerror="this.onerror=null;this.src='${rvLogoSrc}';">
        </span>
        <span class="nmkrv-fab-online-dot" aria-hidden="true"></span>
        <span class="ssmrv-trigger-badge" id="ssmrvFabBadge">1</span>
        <span class="nmkrv-fab-close-icon" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </span>
      </button>

      <!-- Main Chat Window -->
      <div class="ssmrv-chat-window" id="ssmrvChatWindow" role="dialog" aria-label="NMKRV Chatbot" aria-modal="false">
        <!-- Header -->
        <header class="ssmrv-chat-header">
          <div class="ssmrv-header-info">
            <div class="ssmrv-avatar-container" id="ssmrvHeaderAvatarBtn" role="button" tabindex="0" title="Tap Garuda!" aria-label="Tap Garuda mascot">
              <div class="ssmrv-avatar-wrapper">
                <img src="${garudaBase}av-maroon-welcome.png" alt="Garuda Mascot" class="ssmrv-avatar-img" id="ssmrvHeaderGarudaAvatar" onerror="this.onerror=null;this.src='${rvLogoSrc}';">
              </div>
              <span class="ssmrv-status-indicator" title="Online"></span>
            </div>
            <div class="ssmrv-header-text">
              <span class="ssmrv-college-title">
                Garuda · NMKRV <span class="ssmrv-verified-badge">✓</span>
              </span>
              <span class="ssmrv-college-subtitle" id="ssmrvHeaderStatusText">
                <span>●</span> ${DEFAULT_STATUS_TEXT}
              </span>
            </div>
          </div>
          <div class="ssmrv-header-actions">
            <button type="button" class="ssmrv-garuda-size-btn" id="ssmrvGarudaSizeBtn" title="Adjust Garuda Mascot Size (S / M / L / XL)" aria-label="Adjust Garuda mascot size">🦅 M</button>
            <button type="button" class="ssmrv-header-btn" id="ssmrvClearChat" title="Clear Chat &amp; Reset Garuda" aria-label="Clear chat history">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
            </button>
            <button type="button" class="ssmrv-header-btn" id="ssmrvCloseChat" title="Close Chat" aria-label="Close chatbot window">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
            </button>
          </div>
        </header>

        <!-- Breadcrumb Bar -->
        <div class="ssmrv-breadcrumb-bar" id="ssmrvBreadcrumb">
          <span>Navigation:</span>
          <span class="ssmrv-breadcrumb-link" id="ssmrvBreadcrumbCurrent">Main Menu</span>
        </div>

        <!-- Chat Stage: Spotlight Bento Hero + Live Messages -->
        <div class="ssmrv-chat-stage">
          <div class="ssmrv-spotlight-hero" id="ssmrvGarudaHero">
            <div class="dc-top-garuda">
              <div class="ssmrv-garuda-hero-figure" id="ssmrvGarudaHeroFigure" title="High-five Garuda!" role="button" tabindex="0" aria-label="Tap Garuda mascot">
                <span class="ssmrv-garuda-cheer-bubble" id="ssmrvGarudaCheerBubble" aria-live="polite">Go NMKRV! 🦅</span>
                <img src="${garudaBase}maroon-welcome.png" alt="Garuda Mascot welcoming you" id="ssmrvGarudaHeroImg" onerror="this.onerror=null;this.src='${rvLogoSrc}';">
              </div>
              <div class="dc-top-copy">
                <h2 class="dc-top-title">Hey! I'm Garuda 🦅</h2>
                <div class="ssmrv-garuda-hero-badge">Tap an NMKRV highlight or ask anything below:</div>
              </div>
              <button type="button" class="ssmrv-split-toggle" id="ssmrvSplitToggle" title="Collapse or expand Spotlight cards" aria-label="Toggle Spotlight Bento cards">▾</button>
            </div>
            <div class="dc-story-row">
              <button type="button" class="dc-story-card ssmrv-garuda-topic-pill" data-hero-flow="research_iqac_exams">
                <div class="s-ico">🔬</div>
                <div class="s-title">DST-FIST</div>
                <div class="s-sub">₹1.1 Cr Science</div>
              </button>
              <button type="button" class="dc-story-card ssmrv-garuda-topic-pill" data-hero-flow="programmes">
                <div class="s-ico">🎓</div>
                <div class="s-title">Degrees</div>
                <div class="s-sub">UG · PG · B.Ed</div>
              </button>
              <button type="button" class="dc-story-card ssmrv-garuda-topic-pill" data-hero-flow="faculty">
                <div class="s-ico">👩‍🏫</div>
                <div class="s-title">Faculty</div>
                <div class="s-sub">116+ Profiles</div>
              </button>
            </div>
            <div class="dc-quick-strip">
              <button type="button" class="dc-quick-pill ssmrv-garuda-topic-pill" data-hero-flow="placements">💼 DISHA Placements</button>
              <button type="button" class="dc-quick-pill ssmrv-garuda-topic-pill" data-hero-flow="admissions">📝 Admissions</button>
              <button type="button" class="dc-quick-pill ssmrv-garuda-topic-pill" data-hero-flow="campus_navigation">📍 Jayanagar Map</button>
            </div>
          </div>

          <!-- Messages Area -->
          <div class="ssmrv-chat-messages" id="ssmrvMessages" role="log" aria-live="polite" aria-label="Chat messages"></div>
        </div>

        <!-- Typing Indicator -->
        <div class="ssmrv-typing-indicator" id="ssmrvTyping">
          <div class="ssmrv-typing-av">
            <img src="${garudaBase}av-maroon-thinking.png" alt="Garuda thinking" id="ssmrvTypingAvatarImg" onerror="this.onerror=null;this.src='${rvLogoSrc}';">
          </div>
          <div class="ssmrv-typing-bubble">
            <span class="ssmrv-typing-dot"></span>
            <span class="ssmrv-typing-dot"></span>
            <span class="ssmrv-typing-dot"></span>
            <span class="ssmrv-typing-label" id="ssmrvTypingLabel">Garuda is checking...</span>
          </div>
        </div>

        <!-- Quick Action Buttons Container -->
        <div class="ssmrv-actions-container" id="ssmrvActions"></div>

        <!-- Input Bar -->
        <form class="ssmrv-chat-input-bar" id="ssmrvInputForm">
          <input type="text" class="ssmrv-chat-input" id="ssmrvInput" placeholder="Ask Garuda about B.Sc, BCA, M.Sc Data Science..." autocomplete="off">
          <button type="submit" class="ssmrv-chat-send-btn" id="ssmrvSend" title="Send Message">
            <svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="22" y1="2" x2="11" y2="13"></line>
              <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
            </svg>
          </button>
        </form>

        <!-- Footer -->
        <div class="ssmrv-chat-footer">
          Official Admissions Portal • <a href="https://nmkrv.edu.in" target="_blank" rel="noopener noreferrer">nmkrv.edu.in</a>
        </div>
      </div>
    `;

    let container = document.getElementById('ssmrv-chatbot-root');
    if (container) {
      container.classList.add('ssmrv-chatbot-widget');
      container.dataset.mounted = '1';
      container.innerHTML = widgetHtml;
    } else {
      container = document.createElement('div');
      container.id = 'ssmrv-chatbot-root';
      container.className = 'ssmrv-chatbot-widget';
      container.dataset.mounted = '1';
      container.innerHTML = widgetHtml;
      document.body.appendChild(container);
    }
  }

  // ─── Event Binding ───────────────────────────────────────────
  function attachEvents() {
    triggerBtn.addEventListener('click', toggleChat);
    document.getElementById('ssmrvCloseChat').addEventListener('click', toggleChat);
    document.getElementById('ssmrvClearChat').addEventListener('click', clearChat);

    if (welcomePrompt) {
      welcomePrompt.addEventListener('click', (e) => {
        if (e.target.id === 'ssmrvPromptClose' || (e.target.closest && e.target.closest('#ssmrvPromptClose'))) {
          e.stopPropagation();
          welcomePrompt.classList.add('is-hidden');
          welcomePrompt.style.display = 'none';
          welcomePromptDismissed = true;
          try { localStorage.setItem(GREETING_DISMISSED_KEY, '1'); } catch (err) {}
          saveState();
        } else {
          welcomePrompt.classList.add('is-hidden');
          welcomePrompt.style.display = 'none';
          if (!isOpen) toggleChat();
        }
      });
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isOpen) {
        toggleChat();
        if (triggerBtn) triggerBtn.focus();
      }
    });

    document.getElementById('ssmrvInputForm').addEventListener('submit', (e) => {
      e.preventDefault();
      handleUserSubmit();
    });

    const breadcrumbLink = document.getElementById('ssmrvBreadcrumbCurrent');
    if (breadcrumbLink) breadcrumbLink.addEventListener('click', goToMainMenu);

    if (chatMessages) {
      chatMessages.addEventListener('click', (e) => {
        if (e.target.closest('a')) return;
        const profileCard = e.target.closest('.ssmrv-dept-profile-item[data-profile-id]');
        if (profileCard) {
          const pid = profileCard.getAttribute('data-profile-id');
          if (pid) showFacultyProfile(pid);
        }
      });
    }
  }

  // ─── Garuda Mascot Experience & Emotion Engine ───────────────
  function applyGarudaScale(rawScale, opts = {}) {
    const parsed = parseFloat(rawScale);
    const s = Math.min(1.45, Math.max(0.8, Number.isFinite(parsed) ? parsed : 1.0));
    currentGarudaScale = s;
    if (botRootEl) botRootEl.style.setProperty('--garuda-scale', s.toFixed(2));
    let nearest = GARUDA_SIZE_PRESETS[1];
    let bestDiff = Infinity;
    GARUDA_SIZE_PRESETS.forEach(p => {
      const diff = Math.abs(p.scale - s);
      if (diff < bestDiff) {
        bestDiff = diff;
        nearest = p;
      }
    });
    const badge = bestDiff <= 0.05 ? nearest.label : `${s.toFixed(1)}×`;
    if (garudaSizeBtn) {
      garudaSizeBtn.textContent = `🦅 ${badge}`;
      garudaSizeBtn.title = `Garuda Mascot Size: ${bestDiff <= 0.05 ? nearest.name : 'Custom'} (${s.toFixed(2)}×) — click to cycle`;
    }
    const pgScaleSlider = document.getElementById('pgScaleSlider');
    const pgScaleReadout = document.getElementById('pgScaleReadout');
    if (pgScaleSlider) {
      if (document.activeElement !== pgScaleSlider) pgScaleSlider.value = s.toFixed(2);
      pgScaleSlider.style.setProperty('--attr-min', pgScaleSlider.min || '0.80');
      pgScaleSlider.style.setProperty('--attr-max', pgScaleSlider.max || '1.45');
      pgScaleSlider.style.setProperty('--control-value', s.toFixed(2));
      pgScaleSlider.setAttribute('aria-valuetext', `${s.toFixed(2)}× (${badge})`);
    }
    if (pgScaleReadout) {
      pgScaleReadout.textContent = `${s.toFixed(2)}× (${badge})`;
    }
    if (!opts.skipSave) {
      try { localStorage.setItem(SCALE_STORAGE_KEY, s.toFixed(2)); } catch (e) {}
    }
    if (opts.announce && headerStatusText) {
      if (garudaScaleStatusTimer) clearTimeout(garudaScaleStatusTimer);
      headerStatusText.innerHTML = `<span>●</span> Mascot Size: ${bestDiff <= 0.05 ? nearest.name : 'Custom'} (${s.toFixed(2)}×)`;
      garudaScaleStatusTimer = setTimeout(() => {
        if (headerStatusText) headerStatusText.innerHTML = `<span>●</span> ${DEFAULT_STATUS_TEXT}`;
      }, 1800);
    }
  }

  function setHeroGarudaPose(pose, badgeLabel) {
    if (!garudaHeroImg) return;
    const validPose = ['welcome', 'thinking', 'laptop', 'thumbsup'].includes(pose) ? pose : 'welcome';
    if (garudaHeroImg.dataset.pose !== validPose) {
      garudaHeroImg.src = `${getGarudaBaseUrl()}maroon-${validPose}.png`;
      garudaHeroImg.dataset.pose = validPose;
      if (prefersReducedMotionQuery()) {
        garudaHeroImg.classList.remove('pose-swap');
        void garudaHeroImg.offsetWidth;
        garudaHeroImg.classList.add('pose-swap');
      }
    }
    if (garudaHeroBadge && badgeLabel) {
      garudaHeroBadge.textContent = badgeLabel;
    } else if (garudaHeroBadge && !badgeLabel && validPose === 'welcome') {
      garudaHeroBadge.textContent = 'Tap an NMKRV highlight or ask anything below:';
    }
  }

  function triggerLauncherPeek() {
    if (isOpen) return;
    if (garudaPeekTimer) clearTimeout(garudaPeekTimer);
    if (welcomePrompt && !welcomePrompt.classList.contains('is-hidden') && welcomePrompt.style.display !== 'none') {
      welcomePrompt.classList.remove('peek-wave');
      void welcomePrompt.offsetWidth;
      welcomePrompt.classList.add('peek-wave');
      garudaPeekTimer = setTimeout(() => {
        if (welcomePrompt) welcomePrompt.classList.remove('peek-wave');
      }, 1450);
    } else if (triggerBtn) {
      triggerBtn.classList.remove('peek-active');
      void triggerBtn.offsetWidth;
      triggerBtn.classList.add('peek-active');
      garudaPeekTimer = setTimeout(() => {
        if (triggerBtn) triggerBtn.classList.remove('peek-active');
      }, 2200);
    }
  }

  function spawnGarudaSparks(host) {
    if (!host || !prefersReducedMotionQuery()) return;
    const colors = ['#f3b743', '#7a1c3e', '#38bdf8', '#fde047'];
    for (let i = 0; i < 8; i++) {
      const spark = document.createElement('span');
      spark.className = 'ssmrv-garuda-spark';
      spark.setAttribute('aria-hidden', 'true');
      const angle = (i * 45) * (Math.PI / 180);
      const dist = 28 + (i % 2) * 8;
      spark.style.setProperty('--dx', `${Math.round(Math.cos(angle) * dist)}px`);
      spark.style.setProperty('--dy', `${Math.round(Math.sin(angle) * dist)}px`);
      spark.style.setProperty('--rot', `${(i % 2 === 0 ? 1 : -1) * (95 + i * 12)}deg`);
      spark.style.setProperty('--spark-color', colors[i % colors.length]);
      host.appendChild(spark);
      const anims = spark.getAnimations ? spark.getAnimations() : [];
      if (anims.length === 0) {
        spark.remove();
      } else {
        Promise.race([
          Promise.allSettled(anims.map(a => a.finished)),
          new Promise(r => setTimeout(r, 900))
        ]).then(() => spark.remove());
      }
    }
  }

  function triggerGarudaCelebration(targetContainer) {
    if (!prefersReducedMotionQuery()) return;
    spawnGarudaSparks(targetContainer || headerAvatarBtn);
    if (!targetContainer && garudaHeroFig && garudaHero && !garudaHero.classList.contains('is-dismissed')) {
      spawnGarudaSparks(garudaHeroFig);
    }
  }

  function setHeaderGarudaMood(mood) {
    if (!headerGarudaAv) return;
    const validMood = ['welcome', 'thinking', 'laptop', 'thumbsup'].includes(mood) ? mood : 'welcome';
    headerGarudaAv.src = `${getGarudaBaseUrl()}av-maroon-${validMood}.png`;
    headerGarudaAv.classList.remove('mood-pop');
    void headerGarudaAv.offsetWidth;
    headerGarudaAv.classList.add('mood-pop');
  }

  function dismissGarudaHero() {
    // Spotlight Bento header remains accessible cleanly; users can collapse via #ssmrvSplitToggle
  }

  function showGarudaHero() {
    if (garudaHero) garudaHero.classList.remove('is-compact', 'is-scroll-hidden');
    const toggleBtn = document.getElementById('ssmrvSplitToggle');
    if (toggleBtn) toggleBtn.textContent = '▾';
    setHeroGarudaPose('welcome');
    setHeaderGarudaMood('welcome');
  }

  function cheerGaruda() {
    const cheerMsg = GARUDA_CHEERS[garudaCheerIdx % GARUDA_CHEERS.length];
    garudaCheerIdx++;
    [headerAvatarBtn, garudaHeroFig].forEach(el => {
      if (!el) return;
      el.classList.add('hop');
      setTimeout(() => el.classList.remove('hop'), 420);
    });
    if (garudaCheer && garudaHero && !garudaHero.classList.contains('is-dismissed')) {
      garudaCheer.textContent = cheerMsg;
      garudaCheer.classList.add('show');
    }
    if (headerStatusText) {
      headerStatusText.innerHTML = `<span>●</span> ${cheerMsg}`;
      triggerGarudaCelebration();
    }
    if (garudaCheerTimer) clearTimeout(garudaCheerTimer);
    garudaCheerTimer = setTimeout(() => {
      if (garudaCheer) garudaCheer.classList.remove('show');
      if (headerStatusText) headerStatusText.innerHTML = `<span>●</span> ${DEFAULT_STATUS_TEXT}`;
    }, 2200);
  }

  function getGarudaMood(intentHint) {
    if (!intentHint) return 'welcome';
    const h = String(intentHint).toLowerCase();
    if (h === 'thinking' || h.includes('fuzzy') || h.includes('fallback') || h.includes('navigation') || h.includes('contact')) {
      return 'thinking';
    }
    if (
      h.includes('placement') || h.includes('disha') || h.includes('admission') ||
      h.includes('scholarship') || h.includes('alumni') || h.includes('centres_clubs') ||
      h.includes('campus')
    ) {
      return 'thumbsup';
    }
    if (
      h.includes('programme') || h.includes('bsc') || h.includes('ba_') || h.includes('bcom') ||
      h.includes('bba') || h.includes('bca') || h.includes('pg_') || h.includes('phd') ||
      h.includes('data science') || h.includes('faculty') || h.includes('profile') ||
      h.includes('research') || h.includes('iqac') || h.includes('prospectus') ||
      h.includes('download') || h.includes('principal') || h.includes('suchithra')
    ) {
      return 'laptop';
    }
    return 'welcome';
  }

  function getTypingHint(intentHint) {
    if (!intentHint) return 'Garuda is checking...';
    const h = String(intentHint).toLowerCase();
    if (h.includes('placement') || h.includes('disha')) return 'Garuda is checking DISHA placements...';
    if (h.includes('research') || h.includes('iqac')) return 'Garuda is checking DST-FIST & Research...';
    if (h.includes('programme') || h.includes('bsc') || h.includes('bca') || h.includes('pg_') || h.includes('bcom') || h.includes('bba') || h.includes('ba_')) {
      return 'Garuda is fetching NMKRV degree details...';
    }
    if (h.includes('faculty') || h.includes('profile') || h.includes('principal') || h.includes('suchithra')) {
      return 'Garuda is looking up 116+ NMKRV faculty...';
    }
    if (h.includes('admission')) return 'Garuda is checking admissions...';
    if (h.includes('navigation') || h.includes('campus')) return 'Garuda is checking Jayanagar campus info...';
    if (h === 'thinking' || h.includes('fallback')) return 'Garuda is thinking carefully...';
    return 'Garuda is checking...';
  }

  function initGarudaExperience() {
    if (garudaSizeBtn) {
      garudaSizeBtn.addEventListener('click', () => {
        let idx = GARUDA_SIZE_PRESETS.findIndex(p => Math.abs(p.scale - currentGarudaScale) <= 0.06);
        if (idx === -1) idx = 1;
        const next = GARUDA_SIZE_PRESETS[(idx + 1) % GARUDA_SIZE_PRESETS.length];
        applyGarudaScale(next.scale, { announce: true });
      });
    }

    if (headerAvatarBtn) {
      headerAvatarBtn.addEventListener('click', cheerGaruda);
      headerAvatarBtn.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cheerGaruda(); }
      });
    }
    if (garudaHeroFig) {
      garudaHeroFig.addEventListener('click', cheerGaruda);
      garudaHeroFig.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cheerGaruda(); }
      });
    }

    const splitToggleBtn = document.getElementById('ssmrvSplitToggle');
    if (splitToggleBtn && garudaHero) {
      splitToggleBtn.addEventListener('click', () => {
        const compact = garudaHero.classList.toggle('is-compact');
        splitToggleBtn.textContent = compact ? '▸' : '▾';
      });
    }

    if (garudaHero) {
      let tiltRaf = null;
      garudaHero.addEventListener('pointermove', (e) => {
        if (e.pointerType && e.pointerType !== 'mouse') return;
        if (!prefersReducedMotionQuery() || garudaHero.classList.contains('is-compact')) return;
        if (tiltRaf) cancelAnimationFrame(tiltRaf);
        tiltRaf = requestAnimationFrame(() => {
          const rect = garudaHero.getBoundingClientRect();
          if (!rect.width || !rect.height) return;
          const nx = (e.clientX - rect.left) / rect.width - 0.5;
          const ny = (e.clientY - rect.top) / rect.height - 0.5;
          garudaHero.style.setProperty('--tilt-x', `${(nx * 10).toFixed(2)}deg`);
          garudaHero.style.setProperty('--tilt-y', `${(-ny * 8).toFixed(2)}deg`);
          garudaHero.classList.add('tilt-active');
        });
      });
      garudaHero.addEventListener('pointerleave', () => {
        if (tiltRaf) cancelAnimationFrame(tiltRaf);
        garudaHero.classList.remove('tilt-active');
        garudaHero.style.setProperty('--tilt-x', '0deg');
        garudaHero.style.setProperty('--tilt-y', '0deg');
      });
    }

    const hoverPoseMap = {
      research_iqac_exams: ['laptop', '🔬 DST-FIST ₹1.1 Cr & DBT-STAR Science Grants!'],
      programmes: ['laptop', '🎓 B.Sc, BCA, B.Com, BBA, M.Sc Data Science & B.Ed'],
      faculty: ['laptop', '👩‍🏫 116+ Verified NMKRV Faculty Profiles'],
      placements: ['thumbsup', '💼 DISHA Placement & Career Guidance Cell!'],
      admissions: ['thumbsup', '✨ Co-Educational & Autonomous Admissions 2026!'],
      campus_navigation: ['thinking', '📍 Jayanagar 3rd Block · Bengaluru']
    };
    document.querySelectorAll('.ssmrv-garuda-topic-pill[data-hero-flow]').forEach(btn => {
      const showHoverPose = () => {
        if (!garudaHero || garudaHero.classList.contains('is-dismissed')) return;
        const m = hoverPoseMap[btn.dataset.heroFlow] || ['welcome', 'Tap an NMKRV highlight or ask anything below:'];
        setHeroGarudaPose(m[0], m[1]);
      };
      const restoreHoverPose = () => {
        if (!garudaHero || garudaHero.classList.contains('is-dismissed')) return;
        if (!chatInput || !chatInput.value.trim()) setHeroGarudaPose('welcome');
      };
      btn.addEventListener('pointerenter', showHoverPose);
      btn.addEventListener('focus', showHoverPose);
      btn.addEventListener('pointerleave', restoreHoverPose);
      btn.addEventListener('blur', restoreHoverPose);
      btn.addEventListener('click', () => {
        const flowId = btn.dataset.heroFlow;
        appendUserMessage(btn.textContent.trim().replace(/\s+/g, ' '));
        navigateTo(flowId, true, true);
      });
    });

    if (chatInput) {
      chatInput.addEventListener('focus', () => {
        if (garudaHero && !garudaHero.classList.contains('is-dismissed') && !chatInput.value.trim()) {
          setHeroGarudaPose('thinking', '🦅 Garuda is listening...');
        }
      });
      chatInput.addEventListener('blur', () => {
        if (garudaHero && !garudaHero.classList.contains('is-dismissed') && !chatInput.value.trim()) {
          setHeroGarudaPose('welcome');
        }
      });
      chatInput.addEventListener('input', (e) => {
        const val = (e.target.value || '').trim();
        if (garudaHero && !garudaHero.classList.contains('is-dismissed')) {
          if (val.length >= 3) setHeroGarudaPose('laptop', '💻 Searching NMKRV knowledge...');
          else if (val.length > 0) setHeroGarudaPose('thinking', '🦅 Garuda is listening...');
          else setHeroGarudaPose('welcome');
        }
      });
    }

    if (chatMessages) {
      chatMessages.addEventListener('scroll', () => {
        if (!garudaHero) return;
        if (chatMessages.scrollTop > 24) {
          garudaHero.classList.add('is-scroll-hidden');
        } else if (chatMessages.scrollTop <= 8) {
          garudaHero.classList.remove('is-scroll-hidden');
        }
      }, { passive: true });
    }

    // Playground Demo API
    let animDemoTimers = [];
    let animDemoRaf = null;
    let isTourRunning = false;
    function clearDemoTimers() {
      animDemoTimers.forEach(t => clearTimeout(t));
      animDemoTimers = [];
      if (animDemoRaf) { cancelAnimationFrame(animDemoRaf); animDemoRaf = null; }
      isTourRunning = false;
    }

    const playgroundApi = {
      open: () => { if (!isOpen) toggleChat(); },
      close: () => { if (isOpen) toggleChat(); },
      setPose: (pose, customBadge) => {
        setHeroGarudaPose(pose, customBadge || null);
        setHeaderGarudaMood(pose);
      },
      setScale: (s, announce = true) => applyGarudaScale(s, { announce }),
      cheer: () => {
        if (!isOpen) toggleChat();
        cheerGaruda();
      },
      celebrate: (targetEl) => triggerGarudaCelebration(targetEl),
      demoAnimation: (id) => {
        clearDemoTimers();
        if (id === 'peek') {
          if (isOpen) toggleChat();
          animDemoTimers.push(setTimeout(() => triggerLauncherPeek(), 120));
          return;
        }
        if (!isOpen) toggleChat();
        if (id === 'swoop') {
          if (chatWindow) {
            chatWindow.classList.remove('is-open');
            void chatWindow.offsetWidth;
            chatWindow.classList.add('is-open');
          }
          setHeroGarudaPose('welcome', '🦅 Spotlight Bento Active');
        } else if (id === 'pose') {
          const poses = [
            ['welcome', '🦅 Hey! Ready to Explore'],
            ['laptop', '💻 116+ Faculty & M.Sc Data Science'],
            ['thinking', '🔬 DST-FIST & Admissions Guide'],
            ['thumbsup', '💼 DISHA Placements Pride!']
          ];
          poses.forEach(([p, badge], idx) => {
            animDemoTimers.push(setTimeout(() => {
              setHeroGarudaPose(p, badge);
              setHeaderGarudaMood(p);
            }, idx * 800));
          });
        } else if (id === 'tilt' && garudaHero) {
          if (garudaHero.classList.contains('is-compact')) {
            garudaHero.classList.remove('is-compact');
          }
          garudaHero.classList.add('tilt-active');
          const start = performance.now();
          const step = (now) => {
            const p = Math.min(1, (now - start) / 1400);
            const ang = p * Math.PI * 2;
            const nx = Math.sin(ang) * 0.45;
            const ny = Math.cos(ang) * 0.35;
            garudaHero.style.setProperty('--tilt-x', `${(nx * 10).toFixed(2)}deg`);
            garudaHero.style.setProperty('--tilt-y', `${(-ny * 8).toFixed(2)}deg`);
            if (p < 1) {
              animDemoRaf = requestAnimationFrame(step);
            } else {
              garudaHero.classList.remove('tilt-active');
              garudaHero.style.setProperty('--tilt-x', '0deg');
              garudaHero.style.setProperty('--tilt-y', '0deg');
            }
          };
          animDemoRaf = requestAnimationFrame(step);
        } else if (id === 'spark') {
          setHeroGarudaPose('thumbsup', '🎉 Milestone Celebration!');
          setHeaderGarudaMood('thumbsup');
          cheerGaruda();
        } else if (id === 'typing') {
          showTyping(true, 'faculty');
          animDemoTimers.push(setTimeout(() => showTyping(false), 1600));
        }
      },
      runAllAnimations: (onStep) => {
        if (isTourRunning) return;
        clearDemoTimers();
        isTourRunning = true;
        const seq = ['peek', 'swoop', 'pose', 'tilt', 'typing', 'spark'];
        seq.forEach((step, idx) => {
          animDemoTimers.push(setTimeout(() => {
            if (typeof onStep === 'function') onStep(step, idx, seq.length);
            playgroundApi.demoAnimation(step);
            if (idx === seq.length - 1) isTourRunning = false;
          }, idx * 1700));
        });
      },
      askSample: (q) => {
        if (!isOpen) toggleChat();
        setTimeout(() => {
          if (chatInput) {
            chatInput.value = q;
            handleUserSubmit();
          }
        }, 250);
      }
    };
    window.ssmrvPlayground = playgroundApi;
    window.nmkrvPlayground = playgroundApi;
  }

  function toggleChat() {
    isOpen = !isOpen;
    if (triggerBtn) triggerBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    if (isOpen) {
      if (triggerBtn) triggerBtn.classList.add('is-open');
      chatWindow.classList.add('is-open');
      if (welcomePrompt) {
        welcomePrompt.classList.add('is-hidden');
        welcomePrompt.style.display = 'none';
      }
      if (fabBadge) fabBadge.style.display = 'none';
      setTimeout(() => { if (chatInput) chatInput.focus(); }, 300);
      resetInactivityTimer();
      if (telemetry) telemetry.trackEvent('chat_opened');
    } else {
      if (triggerBtn) triggerBtn.classList.remove('is-open');
      chatWindow.classList.remove('is-open');
      clearInactivityTimer();
      if (telemetry) telemetry.trackEvent('chat_closed');
    }
    saveState();
  }

  function clearChat() {
    if (confirm('Clear entire conversation history?')) {
      chatMessages.innerHTML = '';
      navHistory = [];
      updateNavUI();
      clearInactivityTimer();
      localStorage.removeItem(STORAGE_KEY);
      showGarudaHero();
      goToMainMenu();
      if (telemetry) telemetry.trackEvent('chat_cleared');
    }
  }

  // ─── Inactivity Engine ────────────────────────────────────────
  function resetInactivityTimer() {
    clearInactivityTimer();
    if (isOpen) {
      inactivityTimer = setTimeout(() => {
        appendBotMessage(
          `Hello 👋<br><br>Let us know if you need any details regarding <b>NMKRV College (Autonomous) programmes, faculty, admissions, or DISHA placements</b>.`,
          null,
          { mood: 'thinking' }
        );
        renderButtons([
          { text: "📚 Explore Programmes", action: "flow:programmes" },
          { text: "📝 Admissions & Apply", action: "flow:admissions" },
          { text: "👨‍🏫 Faculty Directory", action: "flow:faculty" },
          { text: "💼 Placements & Packages", action: "flow:placements" }
        ]);
        saveState();
      }, INACTIVITY_TIMEOUT);
    }
  }

  function clearInactivityTimer() {
    if (inactivityTimer) {
      clearTimeout(inactivityTimer);
      inactivityTimer = null;
    }
  }

  // ─── Multi-Level Navigation History & Backtracking Engine ─────
  function getBreadcrumbName(flowId) {
    if (!flowId) return "Search Result";
    const names = {
      welcome: "Main Menu",
      main_menu: "Main Menu",
      programmes: "Programmes",
      bsc_details: "B.Sc. Programmes",
      ba_details: "B.A. Programmes",
      bcom_details: "B.Com Details",
      bba_details: "BBA Details",
      bca_details: "BCA Details",
      pg_details: "PG Programmes",
      phd_vac_details: "Ph.D. & Value-Added",
      admissions: "Admissions",
      placements: "Placements & DISHA",
      scholarships: "Scholarships",
      faculty: "Faculty Directory",
      faculty_directory: "Faculty Directory",
      faculty_leadership: "Institutional Leadership",
      faculty_commerce: "Commerce Faculty",
      faculty_commerce_mgmt: "Commerce & Management Faculty",
      faculty_bba: "Management (BBA) Faculty",
      faculty_bca: "BCA & CS Faculty",
      faculty_cs_bca: "Computer Science & BCA Faculty",
      faculty_physical_sciences: "Physical & Chemical Sciences",
      faculty_life_sciences: "Life Sciences Faculty",
      faculty_humanities: "Humanities & Media Studies",
      faculty_languages_admin: "Languages, Library & Sports",
      about_nmkrv: "About NMKRV College",
      research_iqac_exams: "IQAC, Research & Exams",
      centres_clubs: "Student Clubs & Associations",
      campus: "Campus Life & Facilities",
      prospectus_downloads: "Official Downloads",
      campus_navigation: "Campus Directions",
      alumni: "Alumni Network",
      contact: "Contact Us"
    };
    return names[flowId] || flowId;
  }

  function updateBreadcrumb(flowId) {
    updateBreadcrumbTitle(getBreadcrumbName(flowId));
  }

  function updateBreadcrumbTitle(title) {
    const breadcrumbEl = document.getElementById('ssmrvBreadcrumbCurrent');
    if (breadcrumbEl) {
      breadcrumbEl.innerText = title;
    }
  }

  function pushNavState(state) {
    if (!state) return;
    if (navHistory.length > 0) {
      const top = navHistory[navHistory.length - 1];
      if (top.type === state.type && top.flowId === state.flowId && top.searchQuery === state.searchQuery) {
        return;
      }
    }
    navHistory.push({
      type: state.type,
      flowId: state.flowId || null,
      searchQuery: state.searchQuery || null,
      resolution: state.resolution ? JSON.parse(JSON.stringify(state.resolution)) : null,
      title: state.title || (state.flowId ? getBreadcrumbName(state.flowId) : (state.searchQuery ? ('Search: ' + state.searchQuery) : 'Main Menu'))
    });
    updateNavUI();
  }

  function updateNavUI() {
    const backBtn = document.getElementById('ssmrvNavBack');
    if (backBtn) {
      if (navHistory.length > 0) {
        backBtn.disabled = false;
        backBtn.classList.remove('is-disabled');
        const top = navHistory[navHistory.length - 1];
        backBtn.title = top.searchQuery ? `Back to search: "${top.searchQuery}"` : `Back to ${top.title || 'previous view'}`;
      } else {
        backBtn.disabled = true;
        backBtn.classList.add('is-disabled');
        backBtn.title = 'No previous view';
      }
    }
  }

  function goBack() {
    if (navHistory.length === 0) {
      goToMainMenu();
      return;
    }

    resetInactivityTimer();
    const prevState = navHistory.pop();
    updateNavUI();

    if (prevState.type === 'search' && prevState.resolution) {
      appendUserMessage(`⬅️ Back to: "${prevState.searchQuery}"`);
      currentViewState = prevState;
      currentFlowId = null;
      updateBreadcrumbTitle(prevState.title || `Search: "${prevState.searchQuery}"`);

      showTyping(true, prevState.flowId || prevState.searchQuery);
      setTimeout(() => {
        showTyping(false);
        appendBotMessage(prevState.resolution.message, prevState.resolution.pageUrl, { mood: getGarudaMood(prevState.flowId || prevState.searchQuery) });
        renderButtons(prevState.resolution.buttons || []);
        saveState();
      }, 350);
    } else if (prevState.flowId) {
      const flowName = getBreadcrumbName(prevState.flowId);
      appendUserMessage(`⬅️ Back to ${flowName}`);
      currentViewState = prevState;
      navigateTo(prevState.flowId, true, false);
    } else {
      goToMainMenu();
    }

    if (telemetry) {
      telemetry.trackEvent('nav_back_clicked', {
        restoredType: prevState.type,
        target: prevState.flowId || prevState.searchQuery
      });
    }
  }

  function goToMainMenu() {
    resetInactivityTimer();
    if (currentFlowId !== 'welcome' && currentFlowId !== 'main_menu') {
      pushNavState(currentViewState);
      appendUserMessage('🏠 Main Menu');
    }
    currentViewState = {
      type: 'flow',
      flowId: 'welcome',
      searchQuery: null,
      resolution: null,
      title: 'Main Menu'
    };
    navigateTo('welcome', true, false);
    if (telemetry) {
      telemetry.trackEvent('main_menu_clicked');
    }
  }

  function navigateTo(flowId, animate = true, pushHistory = true) {
    const flow = CHAT_FLOWS[flowId];
    if (!flow) return;

    if (pushHistory && currentViewState && (currentViewState.flowId !== flowId || currentViewState.type === 'search')) {
      pushNavState(currentViewState);
    }

    currentFlowId = flowId;
    currentViewState = {
      type: 'flow',
      flowId: flowId,
      searchQuery: null,
      resolution: null,
      title: getBreadcrumbName(flowId)
    };

    updateBreadcrumb(flowId);
    updateNavUI();
    resetInactivityTimer();

    const mood = getGarudaMood(flowId);
    if (animate) {
      showTyping(true, flowId);
      setTimeout(() => {
        showTyping(false);
        appendBotMessage(flow.message, flow.pageUrl, { mood });
        renderButtons(flow.buttons || []);
        saveState();
      }, 450);
    } else {
      appendBotMessage(flow.message, flow.pageUrl, { mood, restored: flowId === 'welcome' });
      renderButtons(flow.buttons || []);
      saveState();
    }

    if (telemetry) {
      telemetry.trackEvent('flow_navigated', { flowId });
    }
  }

  // ─── Rendering Helpers ───────────────────────────────────────
  function disableOldButtons() {
    if (!chatMessages) return;
    chatMessages.querySelectorAll('.ssmrv-action-chip').forEach(btn => {
      btn.disabled = true;
    });
  }

  function appendUserMessage(text) {
    disableOldButtons();
    const msgEl = document.createElement('div');
    msgEl.className = 'ssmrv-message user';
    msgEl.dataset.rawText = text;
    msgEl.innerHTML = `
      <div class="ssmrv-msg-avatar">You</div>
      <div class="ssmrv-msg-content-wrap">
        <div class="ssmrv-message-bubble">${escapeHtml(text)}</div>
        <span class="ssmrv-msg-time">${getCurrentTime()}</span>
      </div>
    `;
    chatMessages.appendChild(msgEl);
    scrollToBottom();
  }

  const NMKRV_DEPT_LINK_ENTRIES = [
    ['M.Sc. Data Science', 'https://nmkrv.edu.in/pg-programmes/m-sc-data-science/'],
    ['M.Sc. Chemistry', 'https://nmkrv.edu.in/pg-programmes/m-sc-chemistry/'],
    ['M.Sc. Mathematics', 'https://nmkrv.edu.in/pg-programmes/m-sc-mathematics/'],
    ['M.Sc. Biotechnology', 'https://nmkrv.edu.in/msc-biotechnology/'],
    ['M.A. Journalism & Mass Communication', 'https://nmkrv.edu.in/ma-journalism-mass-communication/'],
    ['Physical & Chemical Sciences', 'https://nmkrv.edu.in/science/'],
    ['Computer Applications', 'https://nmkrv.edu.in/bca/'],
    ['Computer Science', 'https://nmkrv.edu.in/science/cs/'],
    ['Life Sciences', 'https://nmkrv.edu.in/science/'],
    ['Optional English', 'https://nmkrv.edu.in/humanities/optional-english/'],
    ['Optional Kannada', 'https://nmkrv.edu.in/humanities/optional-kannada/'],
    ['B.Sc. B.Ed.', 'https://nmkrv.edu.in/bsc-bed/'],
    ['B.A. B.Ed.', 'https://nmkrv.edu.in/b-a-bed/'],
    ['Biotechnology', 'https://nmkrv.edu.in/science/biotechnology/'],
    ['Chemistry', 'https://nmkrv.edu.in/science/chemistry/'],
    ['Mathematics', 'https://nmkrv.edu.in/science/maths/'],
    ['Physics', 'https://nmkrv.edu.in/science/physics/'],
    ['Botany', 'https://nmkrv.edu.in/science/botany/'],
    ['Zoology', 'https://nmkrv.edu.in/science/zoology/'],
    ['Commerce', 'https://nmkrv.edu.in/commerce/'],
    ['Management', 'https://nmkrv.edu.in/management/'],
    ['Humanities', 'https://nmkrv.edu.in/humanities/'],
    ['Journalism', 'https://nmkrv.edu.in/humanities/journalism/'],
    ['Economics', 'https://nmkrv.edu.in/humanities/economics/'],
    ['History', 'https://nmkrv.edu.in/humanities/history/'],
    ['Sociology', 'https://nmkrv.edu.in/humanities/sociology/'],
    ['English', 'https://nmkrv.edu.in/language/english/'],
    ['Kannada', 'https://nmkrv.edu.in/language/kannada/'],
    ['Hindi', 'https://nmkrv.edu.in/language/hindi/'],
    ['Sanskrit', 'https://nmkrv.edu.in/language/sanskrit/'],
    ['Sciences', 'https://nmkrv.edu.in/science/'],
    ['Science', 'https://nmkrv.edu.in/science/'],
    ['M.Com.', 'https://nmkrv.edu.in/pg-programmes/m-com/'],
    ['B.Com.', 'https://nmkrv.edu.in/commerce/'],
    ['B.Sc.', 'https://nmkrv.edu.in/science/'],
    ['BBA', 'https://nmkrv.edu.in/management/'],
    ['BCA', 'https://nmkrv.edu.in/bca/'],
    ['Ph.D.', 'https://nmkrv.edu.in/phd-programme/']
  ];
  const NMKRV_DEPT_URL_MAP = Object.create(null);
  NMKRV_DEPT_LINK_ENTRIES.forEach(([k, v]) => { NMKRV_DEPT_URL_MAP[k.toLowerCase()] = v; });
  const NMKRV_DEPT_REGEX = new RegExp(
    '(^|[^A-Za-z0-9])(' +
      NMKRV_DEPT_LINK_ENTRIES.map(([k]) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') +
    ')(?=$|[^A-Za-z0-9])',
    'gi'
  );

  function linkifyDepartmentWords(bubbleEl) {
    if (!bubbleEl || typeof document.createTreeWalker !== 'function') return;
    const walker = document.createTreeWalker(bubbleEl, NodeFilter.SHOW_TEXT, null);
    const textNodes = [];
    let n;
    while ((n = walker.nextNode())) {
      const parent = n.parentElement;
      if (!parent) continue;
      if (parent.closest('a, button, code, script, style, .ssmrv-source-link, .ssmrv-visit-website-btn')) continue;
      if (n.nodeValue && NMKRV_DEPT_REGEX.test(n.nodeValue)) {
        NMKRV_DEPT_REGEX.lastIndex = 0;
        textNodes.push(n);
      }
    }
    textNodes.forEach(tn => {
      const txt = tn.nodeValue;
      const frag = document.createDocumentFragment();
      let lastIdx = 0;
      NMKRV_DEPT_REGEX.lastIndex = 0;
      let m;
      while ((m = NMKRV_DEPT_REGEX.exec(txt)) !== null) {
        const prefix = m[1] || '';
        const word = m[2];
        const wordStart = m.index + prefix.length;
        if (wordStart > lastIdx) {
          frag.appendChild(document.createTextNode(txt.slice(lastIdx, wordStart)));
        }
        const url = NMKRV_DEPT_URL_MAP[word.toLowerCase()];
        if (url) {
          const a = document.createElement('a');
          a.href = url;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.className = 'nmkrv-inline-dept-link';
          a.title = `Open official NMKRV ${word} page`;
          a.textContent = word;
          frag.appendChild(a);
        } else {
          frag.appendChild(document.createTextNode(word));
        }
        lastIdx = wordStart + word.length;
      }
      if (lastIdx < txt.length) {
        frag.appendChild(document.createTextNode(txt.slice(lastIdx)));
      }
      if (tn.parentNode) tn.parentNode.replaceChild(frag, tn);
    });
  }

  function appendBotMessage(html, pageUrl = null, opts = {}) {
    const rvLogoSrc = getRvLogoUrl();
    const gBase = getGarudaBaseUrl();
    const mood = ['welcome', 'thinking', 'laptop', 'thumbsup'].includes(opts.mood)
      ? opts.mood
      : getGarudaMood(currentFlowId || (currentViewState && currentViewState.searchQuery));
    const msgEl = document.createElement('div');
    msgEl.className = 'ssmrv-message bot';
    msgEl.dataset.mood = mood;
    if (pageUrl) msgEl.dataset.pageUrl = pageUrl;

    const targetUrl = pageUrl || (typeof CHAT_FLOWS !== 'undefined' && CHAT_FLOWS[currentFlowId] ? CHAT_FLOWS[currentFlowId].pageUrl : null);

    let sourceLinkHtml = '';
    if (targetUrl && !html.includes('ssmrv-source-link')) {
      const displayUrl = targetUrl.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
      sourceLinkHtml = `
        <div class="ssmrv-source-link">
          <span class="ssmrv-source-label">🌐 Official Page:</span>
          <a href="${targetUrl}" target="_blank" rel="noopener noreferrer" class="ssmrv-source-url">
            ${displayUrl} ↗
          </a>
        </div>
      `;
    }

    msgEl.innerHTML = `
      <div class="ssmrv-msg-avatar">
        <img src="${gBase}av-maroon-${mood}.png" alt="Garuda" onerror="this.onerror=null;this.src='${rvLogoSrc}';">
      </div>
      <div class="ssmrv-msg-content-wrap">
        <div class="ssmrv-message-bubble">
          ${html}
          ${sourceLinkHtml}
        </div>
        <span class="ssmrv-msg-time">${escapeHtml(opts.time || getCurrentTime())}</span>
      </div>
    `;
    chatMessages.appendChild(msgEl);
    linkifyDepartmentWords(msgEl.querySelector('.ssmrv-message-bubble'));
    setHeaderGarudaMood(mood);
    if (!opts.restored && garudaHero && !garudaHero.classList.contains('is-dismissed')) {
      setHeroGarudaPose(mood);
    }
    if (!opts.restored && mood === 'thumbsup') {
      triggerGarudaCelebration();
    }
    smartScrollLatestBotMessage();
  }

  function smartScrollLatestBotMessage() {
    const align = () => {
      const botMsgs = chatMessages.querySelectorAll('.ssmrv-message.bot');
      if (!botMsgs.length) {
        scrollToBottom();
        return;
      }
      const lastMsg = botMsgs[botMsgs.length - 1];
      if (typeof chatMessages.getBoundingClientRect === 'function' && typeof lastMsg.getBoundingClientRect === 'function') {
        const containerRect = chatMessages.getBoundingClientRect();
        const msgRect = lastMsg.getBoundingClientRect();
        const targetTop = chatMessages.scrollTop + (msgRect.top - containerRect.top) - 10;
        chatMessages.scrollTop = Math.max(0, targetTop);
      } else {
        chatMessages.scrollTop = Math.max(0, (lastMsg.offsetTop || 0) - 10);
      }
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(align);
    else align();
  }

  function showTyping(show, intentHint) {
    isTyping = show;
    if (show) {
      typingIndicator.classList.add('is-visible');
      if (typingAvImg) typingAvImg.src = `${getGarudaBaseUrl()}av-maroon-thinking.png`;
      if (typingLabel) typingLabel.textContent = getTypingHint(intentHint);
      setHeaderGarudaMood('thinking');
      if (garudaHero && !garudaHero.classList.contains('is-dismissed')) {
        setHeroGarudaPose('thinking', '🔍 Checking NMKRV knowledge...');
      }
    } else {
      typingIndicator.classList.remove('is-visible');
    }
    scrollToBottom();
  }

  function scrollToBottom() {
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  function renderButtons(rawButtons) {
    if (actionsContainer) {
      actionsContainer.innerHTML = '';
      actionsContainer.style.display = 'none';
    }
    disableOldButtons();
    if (!rawButtons) rawButtons = [];

    const filteredButtons = rawButtons.filter(b => {
      const txt = (b.text || '').toLowerCase();
      return !txt.includes('back to main menu') && !txt.includes('return to main menu');
    });

    const finalButtons = [...filteredButtons];
    if (navHistory.length > 0) {
      finalButtons.push({ text: "⬅️ Back", action: "nav:back", isNavBack: true });
    }
    if (currentFlowId !== 'welcome' && currentFlowId !== 'main_menu') {
      finalButtons.push({ text: "🏠 Main Menu", action: "nav:home", isNavHome: true });
    }

    if (finalButtons.length === 0) {
      return;
    }

    const botMsgs = chatMessages.querySelectorAll('.ssmrv-message.bot');
    const latestBot = botMsgs[botMsgs.length - 1];
    const targetWrap = latestBot ? (latestBot.querySelector('.ssmrv-msg-content-wrap') || latestBot) : actionsContainer;
    if (!targetWrap) return;

    const existingInline = targetWrap.querySelector('.ssmrv-inline-actions');
    if (existingInline) existingInline.remove();

    const inlineContainer = document.createElement('div');
    inlineContainer.className = 'ssmrv-inline-actions';

    finalButtons.forEach(btn => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'ssmrv-action-chip';
      if (btn.isNavBack) chip.classList.add('is-nav-back');
      if (btn.isNavHome) chip.classList.add('is-nav-home');
      if (btn.action && btn.action.startsWith('profile:')) chip.classList.add('is-profile-chip');
      if (btn.isPrimary || (btn.action && (btn.action.includes('inquiry') || btn.action.includes('fee')))) chip.classList.add('is-primary');
      chip.innerHTML = btn.text;

      chip.addEventListener('click', () => {
        if (chip.disabled) return;
        resetInactivityTimer();
        if (btn.action === 'nav:back') {
          goBack();
        } else if (btn.action === 'nav:home') {
          goToMainMenu();
        } else if (btn.url) {
          if (btn.url.startsWith('tel:')) {
            window.location.href = btn.url;
          } else {
            window.open(btn.url, '_blank');
          }
          if (telemetry) telemetry.trackEvent('external_link_clicked', { url: btn.url, label: btn.text });
        } else if (btn.action) {
          if (btn.action.startsWith('profile:')) {
            const profileId = btn.action.replace('profile:', '');
            showFacultyProfile(profileId);
          } else if (btn.action.startsWith('flow:')) {
            const targetFlow = btn.action.replace('flow:', '');
            appendUserMessage(btn.text.replace(/^[^\w\s]+/, '').trim());
            if (targetFlow === 'welcome' || targetFlow === 'main_menu') {
              goToMainMenu();
            } else {
              navigateTo(targetFlow);
            }
          } else if (btn.action.startsWith('faq:')) {
            const question = btn.action.replace('faq:', '');
            appendUserMessage(question);
            handleFaqAnswer(question);
          }
        }
      });

      inlineContainer.appendChild(chip);
    });

    const timeEl = targetWrap.querySelector('.ssmrv-msg-time');
    if (timeEl && typeof targetWrap.insertBefore === 'function') targetWrap.insertBefore(inlineContainer, timeEl);
    else targetWrap.appendChild(inlineContainer);

    smartScrollLatestBotMessage();
  }

  // ─── Rich Faculty Profile Rendering & Navigation ──────────────
  function findFacultyById(facultyId) {
    if (typeof SSMRV_FACULTY_CATALOG === 'undefined') return null;
    return SSMRV_FACULTY_CATALOG.find(f => f.id === facultyId) || null;
  }

  function buildFacultyProfileCardHtml(fac) {
    if (!fac) return '';
    const qualHtml = fac.qualifications ? `<div class="ssmrv-fac-row"><span class="ssmrv-fac-label">🎓 Qualifications</span><span class="ssmrv-fac-val">${fac.qualifications}</span></div>` : '';
    const expHtml = fac.experience ? `<div class="ssmrv-fac-row"><span class="ssmrv-fac-label">⏳ Experience</span><span class="ssmrv-fac-val">${fac.experience}</span></div>` : '';
    const specHtml = fac.specialisation ? `<div class="ssmrv-fac-row"><span class="ssmrv-fac-label">🔬 Areas of Expertise</span><span class="ssmrv-fac-val">${fac.specialisation}</span></div>` : '';
    const commHtml = fac.committee ? `<div class="ssmrv-fac-row"><span class="ssmrv-fac-label">🛡️ Institutional Role</span><span class="ssmrv-fac-val ssmrv-fac-role-val">${fac.committee}</span></div>` : '';
    const bioHtml = fac.bio ? `<div class="ssmrv-fac-section"><div class="ssmrv-fac-sec-title">📖 Profile Overview</div><div class="ssmrv-fac-sec-text">${fac.bio}</div></div>` : '';
    const highHtml = fac.highlights ? `<div class="ssmrv-fac-section"><div class="ssmrv-fac-sec-title">🏆 Publications &amp; Highlights</div><div class="ssmrv-fac-sec-text">${fac.highlights}</div></div>` : '';
    const emailHtml = fac.email ? `✉️ <a href="mailto:${fac.email}">${fac.email}</a>` : '';
    const phoneHtml = fac.phone ? `📞 <a href="tel:${fac.phone.replace(/\s+/g, '')}">${fac.phone}</a>` : '';
    const contactBar = (emailHtml || phoneHtml) ? `<div class="ssmrv-fac-contact">${emailHtml}${emailHtml && phoneHtml ? ' &nbsp;•&nbsp; ' : ''}${phoneHtml}</div>` : '';
    const visitWebsiteBtn = fac.url ? `
      <div class="ssmrv-fac-actions">
        <a href="${fac.url}" target="_blank" rel="noopener noreferrer" class="ssmrv-visit-website-btn">
          🌐 Visit Official Website Page ↗
        </a>
      </div>` : '';

    return `
      <div class="ssmrv-faculty-card">
        <div class="ssmrv-faculty-name">${fac.name}</div>
        <div class="ssmrv-faculty-badges">
          <span class="ssmrv-badge-desig">${fac.designation}</span>
          <span class="ssmrv-badge-dept">${fac.department}</span>
        </div>
        ${visitWebsiteBtn}
        <div class="ssmrv-faculty-meta">
          ${qualHtml}
          ${expHtml}
          ${specHtml}
          ${commHtml}
        </div>
        ${bioHtml}
        ${highHtml}
        ${contactBar}
      </div>`;
  }

  function buildFacultyProfileResolution(fac, extraButtons = []) {
    if (!fac) return null;
    const deptBtn = fac.deptFlow
      ? { text: `🏛️ ${fac.department} Faculty`, action: `flow:${fac.deptFlow}` }
      : { text: "👨‍🏫 Faculty Directory", action: "flow:faculty" };
    return {
      type: 'response',
      pageUrl: fac.url,
      message: buildFacultyProfileCardHtml(fac),
      buttons: [
        { text: "🌐 Visit Official Website Page ↗", url: fac.url, isPrimary: true },
        ...extraButtons,
        deptBtn,
        { text: "👨‍🏫 Faculty Directory", action: "flow:faculty" }
      ]
    };
  }

  function showFacultyProfile(facultyId) {
    const fac = findFacultyById(facultyId);
    if (!fac || isTyping) return;

    pushNavState(currentViewState);
    resetInactivityTimer();
    appendUserMessage(`${fac.name}`);

    const resolution = buildFacultyProfileResolution(fac);
    currentFlowId = null;
    currentViewState = {
      type: 'search',
      flowId: null,
      searchQuery: fac.name,
      resolution: resolution,
      title: `Profile: ${fac.name}`
    };
    updateBreadcrumbTitle(`Profile: ${fac.name}`);
    updateNavUI();

    showTyping(true, `profile ${fac.name}`);
    setTimeout(() => {
      showTyping(false);
      appendBotMessage(resolution.message, resolution.pageUrl, { mood: 'laptop' });
      renderButtons(resolution.buttons || []);
      saveState();
    }, 300);

    if (telemetry) {
      telemetry.trackEvent('faculty_profile_viewed', { id: fac.id, name: fac.name, department: fac.department });
    }
  }

  // ─── Algorithms: Fuzzy Search & Intent Matching ───────────────

  function levenshteinDistance(a, b) {
    const matrix = [];
    for (let i = 0; i <= b.length; i++) matrix[i] = [i];
    for (let j = 0; j <= a.length; j++) matrix[0][j] = j;

    for (let i = 1; i <= b.length; i++) {
      for (let j = 1; j <= a.length; j++) {
        if (b.charAt(i - 1) === a.charAt(j - 1)) {
          matrix[i][j] = matrix[i - 1][j - 1];
        } else {
          matrix[i][j] = Math.min(
            matrix[i - 1][j - 1] + 1,
            matrix[i][j - 1] + 1,
            matrix[i - 1][j] + 1
          );
        }
      }
    }
    return matrix[b.length][a.length];
  }

  function calculateFuzzyScore(query, targetKeywords) {
    const queryTokens = query.toLowerCase().split(/\s+/).filter(t => t.length > 1);
    if (queryTokens.length === 0) return 0;

    let score = 0;
    queryTokens.forEach(qToken => {
      targetKeywords.forEach(kw => {
        const kwLower = kw.toLowerCase();
        if (kwLower === qToken) {
          score += 3.0;
        } else if (kwLower.includes(qToken) || qToken.includes(kwLower)) {
          score += 1.8;
        } else {
          const maxLen = Math.max(qToken.length, kwLower.length);
          if (maxLen > 3) {
            const dist = levenshteinDistance(qToken, kwLower);
            if (dist <= 1) {
              score += 1.5;
            } else if (dist <= 2 && maxLen >= 6) {
              score += 0.8;
            }
          }
        }
      });
    });

    return score;
  }

  function resolveUserQuery(rawText) {
    const text = rawText.toLowerCase().trim();

    // 0. Direct Main Menu & Home triggers
    if (/^(menu|main menu|home|start over|options|help menu|show menu)$/i.test(text)) {
      return { type: 'flow', flowId: 'welcome' };
    }

    // 0.b High-Priority Button & Exact Intent Parity (Board of Management before BBA; BBA/BCA before AICTE downloads)
    if (/\b(board of management|institutional leadership|governing council)\b/i.test(text)) {
      return { type: 'flow', flowId: 'faculty_leadership' };
    }
    if (/\b(life sciences? faculty|biotech\w*\s+faculty)\b/i.test(text)) {
      return { type: 'flow', flowId: 'faculty_life_sciences' };
    }
    if (/\b(commerce faculty|b\.?com faculty)\b/i.test(text)) {
      return { type: 'flow', flowId: 'faculty_commerce' };
    }
    if (/\b(bba.*faculty|management faculty)\b/i.test(text)) {
      return { type: 'flow', flowId: 'faculty_bba' };
    }
    if (/\b(bca.*faculty|cs faculty)\b/i.test(text)) {
      return { type: 'flow', flowId: 'faculty_bca' };
    }
    if (/\bbba\b/i.test(text) && !/\b(faculty|hod|dean)\b/i.test(text)) {
      return { type: 'flow', flowId: 'bba_details' };
    }
    if (/\bbca\b/i.test(text) && !/\b(faculty|hod|coordinator)\b/i.test(text)) {
      return { type: 'flow', flowId: 'bca_details' };
    }
    if (/\bofficial downloads?\b/i.test(text)) {
      return { type: 'flow', flowId: 'prospectus_downloads' };
    }

    // 1. Direct Greetings
    if (/^(hi|hello|hey|good morning|good afternoon|namaste|vanakkam)/i.test(text)) {
      return {
        type: 'response',
        message: "Hello! Welcome to <b>NMKRV College (Autonomous)</b>, Jayanagar. How may I help you with programmes, faculty, admissions, or placements today?",
        buttons: [
          { text: "📚 Explore Programmes", action: "flow:programmes" },
          { text: "📝 Admissions & Apply", action: "flow:admissions" },
          { text: "👨‍🏫 Faculty Directory", action: "flow:faculty" },
          { text: "💼 Placements & Packages", action: "flow:placements" },
          { text: "📄 Official Downloads", action: "flow:prospectus_downloads" },
          { text: "📍 Campus Navigation", action: "flow:campus_navigation" }
        ]
      };
    }

    // 1.b Scholarships & Endowments
    if (/\b(scholarship|scholarships|financial aid|ssp|nsp|freeship|merit award|meda)\b/i.test(text)) {
      return { type: 'flow', flowId: 'scholarships' };
    }

    // 1.c Alumni Association Intent
    if (/\b(alumni|alumnus|sammilana|past students|old students)\b/i.test(text)) {
      return { type: 'flow', flowId: 'alumni' };
    }

    // 1.d IQAC, Research, COE & Examinations
    if (/\b(iqac|ccr|research|coe|controller of examination|exam|examinations|naac|nirf|aqar)\b/i.test(text) && !/\b(phd|ph\.d)\b/i.test(text)) {
      return { type: 'flow', flowId: 'research_iqac_exams' };
    }

    // 1.e Smart URL Matcher for "link for X" or "website for Y"
    if (/\b(link|url|website|site|webpage)\b/i.test(text) && typeof SSMRV_ALL_PAGES !== 'undefined') {
      let matchedPage = null;
      for (const p of SSMRV_ALL_PAGES) {
        const tLower = p.title.toLowerCase();
        const uLower = p.url.toLowerCase();
        if (text.includes('bca') && uLower.includes('bca')) { matchedPage = p; break; }
        if ((text.includes('b.com') || text.includes('bcom') || text.includes('commerce')) && uLower.includes('commerce')) { matchedPage = p; break; }
        if (text.includes('bba') && uLower.includes('bba')) { matchedPage = p; break; }
        if ((text.includes('b.sc') || text.includes('bsc')) && uLower.includes('b-sc')) { matchedPage = p; break; }
        if ((text.includes('b.a') || text.includes('journalism')) && uLower.includes('humanities')) { matchedPage = p; break; }
        if (text.includes('placement') && uLower.includes('placement')) { matchedPage = p; break; }
        if ((text.includes('admission') || text.includes('apply')) && uLower.includes('admission')) { matchedPage = p; break; }
        if (text.includes('scholarship') && uLower.includes('scholarship')) { matchedPage = p; break; }
        if (text.includes('alumni') && uLower.includes('alumni')) { matchedPage = p; break; }
        if (text.includes('hostel') && uLower.includes('hostel')) { matchedPage = p; break; }
      }
      if (matchedPage) {
        return {
          type: 'response',
          pageUrl: matchedPage.url,
          message: `Official web link for <b>${escapeHtml(matchedPage.title)}</b>:`,
          buttons: [
            { text: "🌐 Visit Official Webpage ↗", url: matchedPage.url },
            { text: "📚 Explore Programmes", action: "flow:programmes" }
          ]
        };
      }
    }

    // 2. Official Downloads & Prospectus
    if (/\b(prospectus|brochure|disclosure|mandatory disclosure|aicte|catalog|syllabus|calendar|handbook|pdf|download)\b/i.test(text)) {
      return { type: 'flow', flowId: 'prospectus_downloads' };
    }

    // 3. Campus Navigation & Directions
    if (/\b(map|maps|location|address|direction|directions|where is|how to reach|metro|bus|route|campus tour|landmark|visit|come to college|see campus)\b/i.test(text)) {
      return { type: 'flow', flowId: 'campus_navigation' };
    }

    // 4. Comprehensive Faculty, Staff & Statutory Intelligence
    if (typeof SSMRV_FACULTY_CATALOG !== 'undefined' && SSMRV_FACULTY_CATALOG.length > 0) {
      
      // A. Direct Principal & Key Officers Lookups
      if (/\b(principal)\b/i.test(text) && /\b(who|name|profile|message|college|nmkrv|suchithra)\b/i.test(text)) {
        return buildFacultyProfileResolution(findFacultyById('dr-r-suchithra'));
      }

      if (/\b(coe|controller of examination)\b/i.test(text) && /\b(who|name|profile|head|officer)\b/i.test(text)) {
        return buildFacultyProfileResolution(findFacultyById('mrs-shilpa-p'));
      }

      if (/\b(placement|disha)\b/i.test(text) && /\b(officer|manager|head|incharge|in-charge|who is)\b/i.test(text)) {
        return buildFacultyProfileResolution(findFacultyById('ms-chaitra-v-c'), [
          { text: "💼 Placements & Packages", action: "flow:placements" }
        ]);
      }

      if (/\b(bca|computer)\b/i.test(text) && /\b(hod|head|coordinator)\b/i.test(text)) {
        const sneha = findFacultyById('mrs-snehaprabha-v');
        const raghu = findFacultyById('mr-raghavendra-b-l');
        return {
          type: 'response',
          pageUrl: "https://nmkrv.edu.in/cs-and-application/",
          message: `${buildFacultyProfileCardHtml(sneha)}${buildFacultyProfileCardHtml(raghu)}`,
          buttons: [
            { text: "👤 Mrs. Snehaprabha V", action: "profile:mrs-snehaprabha-v" },
            { text: "👤 Mr. Raghavendra B L", action: "profile:mr-raghavendra-b-l" },
            { text: "💻 Computer Science & BCA Faculty", action: "flow:faculty_cs_bca" }
          ]
        };
      }

      if (/\b(commerce|b\.?com|m\.?com|bba|management)\b/i.test(text) && /\b(hod|head|dean)\b/i.test(text)) {
        const savitha = findFacultyById('dr-savitha-b-n');
        const veena = findFacultyById('dr-veena-m-d');
        return {
          type: 'response',
          pageUrl: "https://nmkrv.edu.in/commerce-and-management-faculty-page/",
          message: `${buildFacultyProfileCardHtml(savitha)}${buildFacultyProfileCardHtml(veena)}`,
          buttons: [
            { text: "👤 Dr. Savitha B N (UG Dean & HoD)", action: "profile:dr-savitha-b-n" },
            { text: "👤 Dr. Veena M D (BBA HoD)", action: "profile:dr-veena-m-d" },
            { text: "👤 Dr. Roopa T N (M.Com Co-ordinator)", action: "profile:dr-roopa-t-n" },
            { text: "📊 Commerce & Management Faculty", action: "flow:faculty_commerce_mgmt" }
          ]
        };
      }

      // B. Multi-Token Individual Search across ALL 116 Profiles
      const matchedList = [];
      const textWords = text.replace(/[^a-zA-Z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length >= 3);
      
      for (const fac of SSMRV_FACULTY_CATALOG) {
        const cleanName = fac.name.replace(/^(Dr\.|Mr\.|Mrs\.|Ms\.|Sri\.|Smt\.|Prof\.|Wg\.\s*Cdr\.)\s*/i, '').toLowerCase();
        const rawTokens = cleanName.split(/\s+/).map(t => t.replace(/[^a-zA-Z0-9]/g, '')).filter(t => t.length >= 3);
        const matchesExactWord = rawTokens.some(tok => textWords.includes(tok));
        if (matchesExactWord) {
          matchedList.push(fac);
        }
      }

      if (matchedList.length === 0) {
        for (const fac of SSMRV_FACULTY_CATALOG) {
          const cleanName = fac.name.replace(/^(Dr\.|Mr\.|Mrs\.|Ms\.|Sri\.|Smt\.|Prof\.|Wg\.\s*Cdr\.)\s*/i, '').toLowerCase();
          if (text.includes(cleanName) || cleanName.includes(text)) {
            matchedList.push(fac);
          }
        }
      }

      if (matchedList.length > 0) {
        const primary = matchedList[0];
        const relatedBtns = matchedList.slice(1, 5).map(other => ({
          text: `👤 ${other.name} (${other.department})`,
          action: `profile:${other.id}`
        }));
        return buildFacultyProfileResolution(primary, relatedBtns);
      }

      // Department-specific faculty queries
      if (/\b(bca|computer|software|coding|data science)\b/i.test(text) && /\b(faculty|teacher|professor|hod|staff|who teaches)\b/i.test(text)) {
        return { type: 'flow', flowId: 'faculty_cs_bca' };
      }
      if (/\b(commerce|b\.?com|bba|management|m\.?com|accounting)\b/i.test(text) && /\b(faculty|teacher|professor|hod|staff|who teaches)\b/i.test(text)) {
        return { type: 'flow', flowId: 'faculty_commerce_mgmt' };
      }
      if (/\b(chemistry|physics|mathematics|math|physical science)\b/i.test(text) && /\b(faculty|teacher|professor|hod|staff|who teaches)\b/i.test(text)) {
        return { type: 'flow', flowId: 'faculty_physical_sciences' };
      }
      if (/\b(biotechnology|botany|zoology|genetics|biochemistry|nutrition|life science)\b/i.test(text) && /\b(faculty|teacher|professor|hod|staff|who teaches)\b/i.test(text)) {
        return { type: 'flow', flowId: 'faculty_life_sciences' };
      }
      if (/\b(psychology|journalism|history|economics|sociology|political|humanities|b\.?ed)\b/i.test(text) && /\b(faculty|teacher|professor|hod|staff|who teaches)\b/i.test(text)) {
        return { type: 'flow', flowId: 'faculty_humanities' };
      }
      if (/\b(language|languages|kannada|english|hindi|sanskrit|library|librarian|sports)\b/i.test(text) && /\b(faculty|teacher|professor|hod|staff)\b/i.test(text)) {
        return { type: 'flow', flowId: 'faculty_languages_admin' };
      }
      if (/\b(principal|head of college|director|leader)\b/i.test(text)) {
        return { type: 'flow', flowId: 'faculty_leadership' };
      }
      if (/\b(faculty|teacher|professor|hod|lecturer|staff)\b/i.test(text)) {
        return { type: 'flow', flowId: 'faculty' };
      }
    }

    // 5. Intent Routing for Programs & Flow Targets
    if (/\b(placement|placements|package|salary|recruitment|recruiter|disha)\b/i.test(text)) {
      return { type: 'flow', flowId: 'placements' };
    }
    if (/\b(admission|admissions|apply|application|eligibility|co-ed|coed)\b/i.test(text)) {
      return { type: 'flow', flowId: 'admissions' };
    }
    if (/\b(phd|ph\.d|doctoral|value added|vac|certificate course|b\.?ed|integrated)\b/i.test(text)) {
      return { type: 'flow', flowId: 'phd_vac_details' };
    }
    if (/\b(m\.?sc|m\.?com|m\.?a|postgraduate|pg|master)\b/i.test(text)) {
      return { type: 'flow', flowId: 'pg_details' };
    }
    if (/\b(b\.?sc|science|biotech|botany|zoology|chemistry|physics|mathematics|psychology|nutrition|dietetics|data science)\b/i.test(text)) {
      return { type: 'flow', flowId: 'bsc_details' };
    }
    if (/\b(b\.?a|arts|humanities|journalism|history|economics|sociology|political)\b/i.test(text)) {
      return { type: 'flow', flowId: 'ba_details' };
    }
    if (/\b(b\.?com|commerce|accounting|acca|fintech)\b/i.test(text)) {
      return { type: 'flow', flowId: 'bcom_details' };
    }
    if (/\b(bba|business administration|management)\b/i.test(text)) {
      return { type: 'flow', flowId: 'bba_details' };
    }
    if (/\b(bca|computer|software|coding|it)\b/i.test(text)) {
      return { type: 'flow', flowId: 'bca_details' };
    }
    if (/\b(hostel|accommodation|library|saraswathi|lab|labs|auditorium|shashwathi|gym|sports|facility|facilities)\b/i.test(text)) {
      return { type: 'flow', flowId: 'campus' };
    }
    if (/\b(club|clubs|association|ncc|nss|rotaract|rangers|red cross|cultural|eco|sadbhavana)\b/i.test(text)) {
      return { type: 'flow', flowId: 'centres_clubs' };
    }
    if (/\b(contact|phone|email|call|number|office|help)\b/i.test(text)) {
      return { type: 'flow', flowId: 'contact' };
    }

    // 6. Match against Knowledge Base FAQs
    let bestMatch = null;
    let highestScore = 0;

    SSMRV_FAQS.forEach(faq => {
      const score = calculateFuzzyScore(text, [...faq.keywords, faq.q]);
      if (score > highestScore) {
        highestScore = score;
        bestMatch = faq;
      }
    });

    if (bestMatch && highestScore >= 1.5) {
      return {
        type: 'response',
        pageUrl: SSMRV_CONFIG.websiteUrl,
        message: `<b>${bestMatch.q}</b><br><br>${bestMatch.a}`,
        buttons: [
          { text: "📚 Explore Programmes", action: "flow:programmes" },
          { text: "📝 Admission Procedure", action: "flow:admissions" },
          { text: "📞 Contact College Office", action: "flow:contact" }
        ]
      };
    }

    // 7. Fallback handler
    return {
      type: 'response',
      pageUrl: SSMRV_CONFIG.websiteUrl,
      message: "I want to make sure you get the exact information! Please select an option below:",
      buttons: [
        { text: "📚 Explore Programmes", action: "flow:programmes" },
        { text: "📝 Admissions & Apply", action: "flow:admissions" },
        { text: "👨‍🏫 Faculty Directory", action: "flow:faculty" },
        { text: "💼 Placements & Packages", action: "flow:placements" },
        { text: "📄 Official Downloads", action: "flow:prospectus_downloads" },
        { text: "📍 Campus Navigation", action: "flow:campus_navigation" }
      ]
    };
  }

  function handleUserSubmit() {
    const text = chatInput.value.trim();
    if (!text || isTyping) return;

    chatInput.value = '';
    appendUserMessage(text);
    resetInactivityTimer();

    pushNavState(currentViewState);

    if (telemetry) {
      telemetry.trackEvent('user_message', { query: text });
    }

    showTyping(true, text);
    setTimeout(() => {
      showTyping(false);
      const resolution = resolveUserQuery(text);

      if (resolution.type === 'flow') {
        currentViewState = {
          type: 'flow',
          flowId: resolution.flowId,
          searchQuery: text,
          resolution: null,
          title: getBreadcrumbName(resolution.flowId)
        };
        navigateTo(resolution.flowId, false, false);
      } else {
        currentFlowId = null;
        currentViewState = {
          type: 'search',
          flowId: null,
          searchQuery: text,
          resolution: resolution,
          title: `Search: "${text}"`
        };
        updateBreadcrumbTitle(`Search: "${text}"`);
        updateNavUI();
        appendBotMessage(resolution.message, resolution.pageUrl, { mood: getGarudaMood(text) });
        renderButtons(resolution.buttons || []);
        saveState();
      }
    }, 450);
  }

  function handleFaqAnswer(question) {
    const faq = SSMRV_FAQS.find(f => f.q === question);
    if (!faq) return;

    pushNavState(currentViewState);
    resetInactivityTimer();
    showTyping(true, question);
    setTimeout(() => {
      showTyping(false);
      const resolution = {
        type: 'response',
        message: `<b>${faq.q}</b><br><br>${faq.a}`,
        buttons: [
          { text: "📚 Explore Programmes", action: "flow:programmes" },
          { text: "📝 Admission Procedure", action: "flow:admissions" },
          { text: "📞 Contact College Office", action: "flow:contact" }
        ]
      };
      currentFlowId = null;
      currentViewState = {
        type: 'search',
        flowId: null,
        searchQuery: question,
        resolution: resolution,
        title: `FAQ: "${question}"`
      };
      updateBreadcrumbTitle(`FAQ: "${question}"`);
      updateNavUI();
      appendBotMessage(resolution.message, null, { mood: getGarudaMood(question) });
      renderButtons(resolution.buttons);
      saveState();
    }, 400);
  }

  // ─── Local Storage Persistence ────────────────────────────────
  function saveState() {
    try {
      const messages = [];
      chatMessages.querySelectorAll('.ssmrv-message').forEach(el => {
        const isBot = el.classList.contains('bot');
        const bubble = el.querySelector('.ssmrv-message-bubble');
        const time = el.querySelector('.ssmrv-msg-time');
        if (bubble) {
          if (isBot) {
            const clone = bubble.cloneNode(true);
            const srcLink = clone.querySelector('.ssmrv-source-link');
            if (srcLink) srcLink.remove();
            messages.push({
              type: 'bot',
              html: clone.innerHTML,
              pageUrl: el.dataset.pageUrl || null,
              mood: el.dataset.mood || 'welcome',
              time: time ? time.innerText : getCurrentTime()
            });
          } else {
            messages.push({
              type: 'user',
              rawText: el.dataset.rawText || bubble.innerText || '',
              time: time ? time.innerText : getCurrentTime()
            });
          }
        }
      });

      const state = {
        schema: UI_SCHEMA_VERSION,
        savedAt: Date.now(),
        isOpen,
        currentFlowId,
        currentViewState,
        navHistory: navHistory.slice(-20),
        welcomePromptDismissed,
        messages: messages.slice(-30)
      };

      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.debug('Failed to save chat state', e);
    }
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;

      const state = JSON.parse(raw);
      if (!state || state.schema !== UI_SCHEMA_VERSION || (state.savedAt && (Date.now() - state.savedAt > SESSION_TTL_MS))) {
        localStorage.removeItem(STORAGE_KEY);
        return false;
      }

      welcomePromptDismissed = state.welcomePromptDismissed || false;
      currentFlowId = state.currentFlowId || 'welcome';
      currentViewState = state.currentViewState || {
        type: 'flow',
        flowId: currentFlowId,
        searchQuery: null,
        resolution: null,
        title: getBreadcrumbName(currentFlowId)
      };
      navHistory = state.navHistory || [];

      if (state.messages && state.messages.length > 0) {
        state.messages.forEach(m => {
          if (m.type === 'bot') {
            appendBotMessage(m.html, m.pageUrl || null, {
              restored: true,
              mood: m.mood || 'welcome',
              time: m.time
            });
          } else {
            appendUserMessage(m.rawText !== undefined ? m.rawText : (m.html || ''));
          }
        });

        if (currentViewState.type === 'search' && currentViewState.resolution) {
          renderButtons(currentViewState.resolution.buttons || []);
          updateBreadcrumbTitle(currentViewState.title || `Search: "${currentViewState.searchQuery}"`);
        } else {
          const flow = CHAT_FLOWS[currentFlowId];
          if (flow && !flow.showForm) {
            renderButtons(flow.buttons || []);
          }
          updateBreadcrumb(currentFlowId);
        }
        updateNavUI();
        return true;
      }
    } catch (e) {
      console.debug('Failed to load chat state', e);
    }
    return false;
  }

  // ─── Utilities ────────────────────────────────────────────────
  function getCurrentTime() {
    const now = new Date();
    return now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  function escapeHtml(str) {
    if (!str) return '';
    return str.replace(/&/g, '&amp;')
              .replace(/</g, '&lt;')
              .replace(/>/g, '&gt;')
              .replace(/"/g, '&quot;')
              .replace(/'/g, '&#039;');
  }

  // ─── Boot ─────────────────────────────────────────────────────
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
