/**
 * ClientHub - Voice Capture for Name & WhatsApp Number
 * Uses Web Speech API when available and parses spoken transcripts into lead fields.
 */

const WORD_TO_DIGIT = {
    zero: '0', oh: '0', o: '0',
    one: '1', two: '2', to: '2', too: '2',
    three: '3', four: '4', for: '4',
    five: '5', six: '6', seven: '7',
    eight: '8', ate: '8', nine: '9'
};

export function isVoiceCaptureSupported() {
    if (typeof window === 'undefined') return false;
    return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function normalizeSpokenDigits(rawText = '') {
    const tokens = String(rawText)
        .toLowerCase()
        .replace(/plus/gi, ' + ')
        .split(/[\s,.-]+/)
        .filter(Boolean);

    let out = '';
    for (const token of tokens) {
        if (token === '+') {
            if (!out.includes('+')) out += '+';
            continue;
        }
        if (/^\+?\d+$/.test(token)) {
            out += token;
            continue;
        }
        if (Object.prototype.hasOwnProperty.call(WORD_TO_DIGIT, token)) {
            out += WORD_TO_DIGIT[token];
        }
    }

    const digitsOnly = out.replace(/[^\d]/g, '');
    if (!digitsOnly) return '';
    return out.startsWith('+') ? `+${digitsOnly}` : digitsOnly;
}

export function parseVoiceLeadTranscript(transcript = '') {
    const clean = String(transcript).trim();
    if (!clean) {
        return { name: '', whatsapp: '', rawTranscript: '' };
    }

    // Match phone-like sequences or spoken number words starting where digits/number words appear
    const digitMatch = clean.match(/(\+?\d[\d\s\-()]{6,}\d)/);
    let namePart = clean;
    let phonePart = '';

    if (digitMatch) {
        phonePart = digitMatch[1];
        namePart = clean.replace(digitMatch[0], ' ');
    } else {
        const spokenNumMatch = clean.match(/\b((?:plus\s+)?(?:zero|oh|o|one|two|to|too|three|four|for|five|six|seven|eight|ate|nine)(?:[\s,-]+(?:zero|oh|o|one|two|to|too|three|four|for|five|six|seven|eight|ate|nine)){5,})\b/i);
        if (spokenNumMatch) {
            phonePart = spokenNumMatch[1];
            namePart = clean.replace(spokenNumMatch[0], ' ');
        }
    }

    const name = namePart
        .replace(/\b(name|is|whatsapp|number|phone|mobile|contact)\b/gi, ' ')
        .replace(/[,:;|-]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    const whatsapp = normalizeSpokenDigits(phonePart || clean);

    return {
        name,
        whatsapp,
        rawTranscript: clean
    };
}

export function startVoiceCapture({ lang = 'en-IN', onInterim, onResult, onError, onStateChange } = {}) {
    const SpeechRec = typeof window !== 'undefined'
        ? (window.SpeechRecognition || window.webkitSpeechRecognition)
        : null;

    if (!SpeechRec) {
        const err = new Error('Voice recognition is not supported in this browser.');
        if (onError) onError(err);
        return { stop() {} };
    }

    const recognition = new SpeechRec();
    recognition.lang = lang;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.continuous = true;

    if (onStateChange) onStateChange('listening');

    recognition.onresult = (event) => {
        let interim = '';
        let finalText = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
            const text = event.results[i][0].transcript;
            if (event.results[i].isFinal) {
                finalText += text;
            } else {
                interim += text;
            }
        }
        if (interim && onInterim) {
            onInterim(interim.trim());
        }
        if (finalText.trim()) {
            const parsed = parseVoiceLeadTranscript(finalText.trim());
            if (onResult) onResult(parsed);
        }
    };

    recognition.onerror = (event) => {
        if (onStateChange) onStateChange('idle');
        if (onError) {
            onError(new Error(event && event.error ? `Voice error: ${event.error}` : 'Voice capture failed'));
        }
    };

    recognition.onend = () => {
        if (onStateChange) onStateChange('idle');
    };

    recognition.start();

    return {
        stop() {
            try {
                recognition.stop();
            } catch {}
            if (onStateChange) onStateChange('idle');
        }
    };
}


// Keep voice capture open across pauses so users can speak both name and mobile number
const VOICE_SILENCE_HOLD_MS = 3500;
if (typeof window !== "undefined") {
  window.CLIENTHUB_VOICE_SILENCE_HOLD_MS = VOICE_SILENCE_HOLD_MS;
}


// CLIENTHUB_VOICE_HOLD_PATCH: Wrap SpeechRecognition so short pauses between name and phone do not prematurely stop capture
(function () {
  if (typeof window === "undefined") return;
  const SILENCE_HOLD_MS = 4500;
  window.CLIENTHUB_VOICE_SILENCE_HOLD_MS = SILENCE_HOLD_MS;

  const NativeSR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!NativeSR || NativeSR.__clienthubHoldWrapped) return;

  function HoldSpeechRecognition() {
    const rec = new NativeSR();
    rec.continuous = true;
    rec.interimResults = true;

    let userStopped = false;
    let accumulatedFinal = "";
    let silenceTimer = null;
    let userOnResult = null;
    let userOnEnd = null;
    let userOnError = null;

    const clearSilenceTimer = () => {
      if (silenceTimer) {
        clearTimeout(silenceTimer);
        silenceTimer = null;
      }
    };

    const scheduleSilenceStop = () => {
      clearSilenceTimer();
      silenceTimer = setTimeout(() => {
        userStopped = true;
        try { rec.stop(); } catch (_) {}
      }, SILENCE_HOLD_MS);
    };

    const origStart = rec.start.bind(rec);
    const origStop = rec.stop.bind(rec);
    const origAbort = rec.abort.bind(rec);

    rec.start = function () {
      userStopped = false;
      accumulatedFinal = "";
      scheduleSilenceStop();
      return origStart();
    };

    rec.stop = function () {
      userStopped = true;
      clearSilenceTimer();
      return origStop();
    };

    rec.abort = function () {
      userStopped = true;
      clearSilenceTimer();
      return origAbort();
    };

    Object.defineProperty(rec, "onresult", {
      get() { return userOnResult; },
      set(fn) { userOnResult = fn; }
    });
    Object.defineProperty(rec, "onend", {
      get() { return userOnEnd; },
      set(fn) { userOnEnd = fn; }
    });
    Object.defineProperty(rec, "onerror", {
      get() { return userOnError; },
      set(fn) { userOnError = fn; }
    });

    rec.addEventListener("result", (event) => {
      scheduleSilenceStop();
      let latestInterim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const chunk = (event.results[i][0]?.transcript || "").trim();
        if (!chunk) continue;
        if (event.results[i].isFinal) {
          accumulatedFinal = (accumulatedFinal + " " + chunk).trim();
        } else {
          latestInterim = (latestInterim + " " + chunk).trim();
        }
      }
      const mergedTranscript = (accumulatedFinal + " " + latestInterim).trim();
      const syntheticEvent = {
        resultIndex: 0,
        results: [
          Object.assign([{ transcript: mergedTranscript, confidence: 0.95 }], { isFinal: true })
        ]
      };
      if (typeof userOnResult === "function") {
        userOnResult.call(rec, syntheticEvent);
      }
    });

    rec.addEventListener("error", (event) => {
      if (!userStopped && (event.error === "no-speech" || event.error === "aborted")) {
        return;
      }
      clearSilenceTimer();
      if (typeof userOnError === "function") {
        userOnError.call(rec, event);
      }
    });

    rec.addEventListener("end", (event) => {
      if (!userStopped) {
        try {
          origStart();
          return;
        } catch (_) {}
      }
      clearSilenceTimer();
      if (typeof userOnEnd === "function") {
        userOnEnd.call(rec, event);
      }
    });

    return rec;
  }

  HoldSpeechRecognition.__clienthubHoldWrapped = true;
  if (window.SpeechRecognition) window.SpeechRecognition = HoldSpeechRecognition;
  if (window.webkitSpeechRecognition) window.webkitSpeechRecognition = HoldSpeechRecognition;
  window.__clienthubStopActiveVoice = function () {
    const btn = document.getElementById("voice-capture-btn");
    if (btn && btn.getAttribute("aria-pressed") === "true") {
      btn.click();
    }
  };
})();
