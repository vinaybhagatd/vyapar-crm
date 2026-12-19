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
    for (let index = 0; index < tokens.length; index += 1) {
        const token = tokens[index];
        if (token === 'double' || token === 'triple') {
            const next = tokens[index + 1];
            if (next && Object.prototype.hasOwnProperty.call(WORD_TO_DIGIT, next)) {
                const repeats = token === 'triple' ? 3 : 2;
                out += WORD_TO_DIGIT[next].repeat(repeats);
                index += 1;
            }
            continue;
        }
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

function mergeTranscript(existing, incoming) {
    const left = String(existing || '').trim().replace(/\s+/g, ' ');
    const right = String(incoming || '').trim().replace(/\s+/g, ' ');
    if (!left) return right;
    if (!right || left === right) return left;
    if (left.toLowerCase().includes(right.toLowerCase())) return left;
    if (right.toLowerCase().includes(left.toLowerCase())) return right;

    const leftWords = left.split(' ');
    const rightWords = right.split(' ');
    const max = Math.min(leftWords.length, rightWords.length);
    for (let overlap = max; overlap > 0; overlap -= 1) {
        const leftTail = leftWords.slice(-overlap).join(' ').toLowerCase();
        const rightHead = rightWords.slice(0, overlap).join(' ').toLowerCase();
        if (leftTail === rightHead) {
            return leftWords.concat(rightWords.slice(overlap)).join(' ');
        }
    }
    return `${left} ${right}`;
}

const CONTEXT_VALUE_MAX_LENGTH = 160;
const CONTEXT_LABELS = [
    { field: 'event', source: '(?:met\\s+(?:you\\s+)?at|at\\s+the\\s+event|event(?:\\s+is)?)' },
    { field: 'company', source: '(?:company(?:\\s+is)?|business(?:\\s+is)?|works\\s+at|working\\s+at)' },
    { field: 'jobTitle', source: '(?:job\\s+title(?:\\s+is)?|role(?:\\s+is)?|designation(?:\\s+is)?|works\\s+as)' },
    { field: 'hook', source: '(?:one[\\s-]?line\\s+hook(?:\\s+is)?|hook(?:\\s+is)?|note(?:\\s+is)?)' },
    { field: 'proof', source: '(?:proof\\s+point(?:\\s+is)?|proof(?:\\s+is)?|quick\\s+result|result(?:\\s+is)?)' }
].map((label) => Object.assign({}, label, {
    anchored: new RegExp('^' + label.source + '$', 'i')
}));
const CONTEXT_STOP_RE = /\b(?:whatsapp|number|phone|mobile|contact|and|with|then)\b[\s,;:.|/\-—–]*$/i;
const CONTEXT_EDGE_PUNCT_RE = /^[\s,;:.|/\-—–]+|[\s,;:.|/\-—–]+$/g;

function cleanContextValue(raw) {
    let value = String(raw || '').replace(CONTEXT_EDGE_PUNCT_RE, '').replace(/\s+/g, ' ').trim();
    let previous = '';
    while (value && value !== previous) {
        previous = value;
        value = value.replace(CONTEXT_STOP_RE, '').replace(CONTEXT_EDGE_PUNCT_RE, '').replace(/\s+/g, ' ').trim();
    }
    if (value.length > CONTEXT_VALUE_MAX_LENGTH) {
        value = value.slice(0, CONTEXT_VALUE_MAX_LENGTH).replace(/\s+\S*$/, '').trim();
    }
    return value;
}

export function parseVoiceOutreachContext(transcript = '') {
    const clean = String(transcript).trim().replace(/\s+/g, ' ');
    const context = { company: '', jobTitle: '', event: '', hook: '', proof: '' };
    if (!clean) return context;

    const combined = new RegExp('\\b(?:' + CONTEXT_LABELS.map((label) => label.source).join('|') + ')\\b', 'gi');
    const matches = [];
    let match;
    while ((match = combined.exec(clean)) !== null) {
        const field = CONTEXT_LABELS.find((label) => label.anchored.test(match[0]));
        if (field) {
            matches.push({ field: field.field, index: match.index, end: match.index + match[0].length });
        }
        if (match[0].length === 0) combined.lastIndex += 1;
    }

    for (let index = 0; index < matches.length; index += 1) {
        const current = matches[index];
        if (context[current.field]) continue;
        const nextStart = index + 1 < matches.length ? matches[index + 1].index : clean.length;
        const value = cleanContextValue(clean.slice(current.end, nextStart));
        if (value) context[current.field] = value;
    }
    return context;
}

export function parseVoiceLeadTranscript(transcript = '') {
    const clean = String(transcript).trim().replace(/\s+/g, ' ');
    if (!clean) {
        return {
            name: '',
            whatsapp: '',
            company: '',
            jobTitle: '',
            event: '',
            hook: '',
            proof: '',
            rawTranscript: ''
        };
    }

    const lower = clean.toLowerCase();
    const digitMatch = clean.match(/(?:\+?\d[\d\s\-().]{6,}\d)/);
    let namePart = clean;
    let phonePart = '';

    if (digitMatch) {
        phonePart = digitMatch[0].trim();
        namePart = clean.replace(digitMatch[0], ' ');
    } else {
        const spokenNumMatch = lower.match(/\b((?:plus\s+)?(?:(?:double|triple)\s+)?(?:zero|oh|o|one|two|to|too|three|four|for|five|six|seven|eight|ate|nine)(?:(?:[\s,-]+(?:double|triple)\s*)?(?:[\s,-]+)?(?:zero|oh|o|one|two|to|too|three|four|for|five|six|seven|eight|ate|nine)){5,})\b/i);
        if (spokenNumMatch) {
            phonePart = spokenNumMatch[1];
            const spokenIndex = lower.indexOf(spokenNumMatch[0]);
            namePart = clean.slice(0, spokenIndex) + ' ' + clean.slice(spokenIndex + spokenNumMatch[0].length);
        }
    }

    const context = parseVoiceOutreachContext(namePart);
    const firstLabel = (() => {
        const combined = new RegExp('\\b(?:' + CONTEXT_LABELS.map((label) => label.source).join('|') + ')\\b', 'i');
        return combined.exec(namePart);
    })();
    const nameSource = firstLabel ? namePart.slice(0, firstLabel.index) : namePart;

    let name = nameSource
        .replace(/\b(my\s+)?name\s*(is|:)?/gi, ' ')
        .replace(/\b(whatsapp|number|phone|mobile|contact)\b/gi, ' ')
        .replace(/[,:;|-]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    const nameWords = name.split(/\s+/).filter(Boolean);
    const dedupedNameWords = [];
    nameWords.forEach((word) => {
        if (!dedupedNameWords.length ||
            dedupedNameWords[dedupedNameWords.length - 1].toLowerCase() !== word.toLowerCase()) {
            dedupedNameWords.push(word);
        }
    });
    name = dedupedNameWords
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
        .join(' ');

    const whatsapp = normalizeSpokenDigits(phonePart || clean);
    return {
        name,
        whatsapp,
        company: context.company,
        jobTitle: context.jobTitle,
        event: context.event,
        hook: context.hook,
        proof: context.proof,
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

    let recognition = null;
    let stopped = false;
    let finalTranscript = '';

    const session = {
        stop() {
            stopped = true;
            if (recognition) {
                try {
                    recognition.stop();
                } catch (_err) {}
            }
            if (onStateChange) onStateChange('idle');
        }
    };

    async function begin() {
        try {
            if (stopped) return;

            recognition = new SpeechRec();
            recognition.lang = lang;
            recognition.interimResults = true;
            recognition.maxAlternatives = 1;
            recognition.continuous = true;

            if (onStateChange) onStateChange('listening');

            recognition.onresult = (event) => {
                let interim = '';
                for (let i = event.resultIndex; i < event.results.length; i++) {
                    const text = String(event.results[i][0].transcript || '').trim();
                    if (!text) continue;
                    if (event.results[i].isFinal) {
                        finalTranscript = mergeTranscript(finalTranscript, text);
                    } else {
                        interim = (interim + ' ' + text).trim();
                    }
                }
                const heard = interim || finalTranscript;
                if (heard && onInterim) onInterim(heard);

                if (finalTranscript) {
                    const parsed = parseVoiceLeadTranscript(finalTranscript);
                    if (onResult) onResult(parsed);
                }
            };

            recognition.onerror = (event) => {
                if (onStateChange) onStateChange('idle');
                if (!onError) return;
                const code = event && event.error ? event.error : '';
                if (code === 'not-allowed' || code === 'service-not-allowed') {
                    onError(new Error('Microphone permission was denied. Allow microphone access and try again.'));
                } else if (code === 'no-speech') {
                    onError(new Error('No speech detected. Click Voice Capture and speak the name and phone number.'));
                } else if (code === 'audio-capture') {
                    onError(new Error('No microphone is available. Connect a microphone and try again.'));
                } else {
                    onError(new Error(code ? `Voice error: ${code}` : 'Voice capture failed.'));
                }
            };

            recognition.onend = () => {
                if (!stopped && onStateChange) onStateChange('idle');
            };

            recognition.start();
        } catch (err) {
            if (stopped) return;
            if (onStateChange) onStateChange('idle');
            const name = err && err.name ? err.name : '';
            if (name === 'NotAllowedError' || name === 'SecurityError') {
                if (onError) onError(new Error('Microphone permission was denied. Allow microphone access and try again.'));
            } else if (onError) {
                onError(new Error(err && err.message ? err.message : 'Unable to start voice capture.'));
            }
        }
    }

    begin();
    return session;
}


// Keep voice capture open across pauses so users can speak both name and mobile number.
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
