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
    recognition.continuous = false;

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
