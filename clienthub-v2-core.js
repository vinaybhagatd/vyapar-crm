/**
 * ClientHub v2 core helpers
 * - Indian visiting-card parser
 * - Local-first v2 state storage + v1 migration
 * - Duplicate detection (normalized last-10 phone digits + lowercase email)
 * - Shared message templates + token interpolation
 * - Backup / restore / CSV helpers
 */
(function (globalScope) {
    'use strict';

    const STORAGE_KEY = 'clienthub_v2_state';
    // High-conversion outreach sequence built on proven pitch frameworks:
    // Pat Flynn (permission-first, give value, easy reply), Alex Hormozi
    // (specific outcome + proof, low effort), Seth Godin (relevant, anticipated,
    // personal), and Chris Voss (no-oriented question / no-pressure close).
    // Keep every message under 50 words for concise WhatsApp deliverability.
    const SEED_TEMPLATES = Object.freeze([
        {
            id: 'tpl_day0_intro',
            step: 0,
            label: 'Day 0 — Intro Pitch',
            text: 'Hi {FirstName}, great meeting you at {Event} today! ({Hook}) I had one quick idea that could help {Company} win more repeat customers on WhatsApp — no pitch, just something useful. Would it be okay if I sent over a 2-line summary?\n\n{NoteContext}'
        },
        {
            id: 'tpl_day2_value',
            step: 2,
            label: 'Day 2 — Value Follow-Up',
            text: 'Hi {FirstName}, quick follow-up for {Company} — one simple WhatsApp follow-up system could cut manual typing and help you reply while the lead is still warm. Quick example from a fellow founder: {Proof}. Worth a 2-minute look, or should I send it as a short note instead?\n\n{NoteContext}'
        },
        {
            id: 'tpl_day5_brochure',
            step: 5,
            label: 'Day 5 — Send Brochure',
            text: 'Hi {FirstName}, no rush — want me to send the 1-page brochure that shows how {Company} can follow up with every visiting card in under 2 minutes? Just reply YES and I\'ll share it here.\n\n{NoteContext}'
        },
        {
            id: 'tpl_day10_loyalty',
            step: 10,
            label: 'Day 10 — Loyalty Offer',
            text: 'Hi {FirstName}, last quick note — we are opening a limited loyalty offer this month for {Company}: faster WhatsApp replies and more repeat orders without hiring extra staff. Would it be crazy if I sent the details? No pressure either way.\n\n{NoteContext}'
        },
        {
            id: 'tpl_expo_opener',
            step: 0,
            label: 'Trade Exhibition Exhibitors — Opener',
            text: 'Hi [Name], saw you exhibited at [Expo Name]. Quick question — after the show, how many visitor cards did your team end up with, and are they all followed up yet?'
        },
        {
            id: 'tpl_expo_followup',
            step: 1,
            label: 'Trade Exhibition Exhibitors — Follow-up Questions',
            text: '- Where are those cards right now — in a bag, on a desk, or already typed into Excel?\n- Who usually enters them, and how many days after the expo does the first WhatsApp or email go out?\n- Was there any promising buyer enquiry from your last show that went quiet because follow-up got delayed?\n- Did anyone on your team accidentally message the same visitor twice or hit a wrong phone number/email?'
        },
        {
            id: 'tpl_expo_demo',
            step: 2,
            label: 'Trade Exhibition Exhibitors — Free 5-Card Demo Handoff',
            text: 'If you still have a stack sitting around, send me photos of just 5 cards right here. I\'ll send back a clean verified list, flag any duplicates, and write ready-to-send WhatsApp drafts for free so you can see if it saves your team hours.'
        },
        {
            id: 'tpl_expo_pilot',
            step: 3,
            label: 'Trade Exhibition Exhibitors — Post-Demo ₹999 Pilot Pitch',
            text: 'Glad that helped! If you want the rest cleaned up the same way, our Lead Rescue Pilot is ₹999 one-time (no subscription) for up to 25 visiting cards — verified list, duplicate check, WhatsApp drafts, action checklist, and CSV export. Want to drop the remaining cards now?'
        },
        {
            id: 'tpl_expo_pricing',
            step: 4,
            label: 'Trade Exhibition Exhibitors — Pricing Probe',
            text: 'For your next big show with ~100 cards, what would you expect a per-expo pack like this to cost?'
        },
        {
            id: 'tpl_re_opener',
            step: 0,
            label: 'Real Estate Brokers — Opener',
            text: 'Hi [Name], quick question from a fellow [City/Area] networking circle — after a busy property expo or weekend of site visits, how do you usually track the visiting cards and contact slips you collect?'
        },
        {
            id: 'tpl_re_followup',
            step: 1,
            label: 'Real Estate Brokers — Follow-up Questions',
            text: '- How many physical cards or slips did you collect in the last 30 days?\n- How long does it usually take before you send floor plans or follow-up texts to everyone?\n- Think back to the last month — did a warm buyer or investor slip through the cracks because you didn\'t message fast enough?\n- Are you paying for any CRM/app or assistant time to enter contacts right now?'
        },
        {
            id: 'tpl_re_demo',
            step: 2,
            label: 'Real Estate Brokers — Free 5-Card Demo Handoff',
            text: 'Send me photos of 5 recent buyer or investor cards on WhatsApp. I\'ll organize them, catch any duplicates, and send back personalized site-visit WhatsApp drafts for free before you decide anything.'
        },
        {
            id: 'tpl_re_pilot',
            step: 3,
            label: 'Real Estate Brokers — Post-Demo ₹999 Pilot Pitch',
            text: 'Ready to clear the rest of your pile? We organize up to 25 visiting cards for ₹999 one-time — no monthly app or subscription. You get clean contacts, duplicate removal, WhatsApp drafts to book visits, and an exportable sheet. Should I reserve one slot for your next 25 cards?'
        }
    ]);

    const LEGACY_DEFAULT_TEMPLATE_IDS = Object.freeze([
        'tpl_day0_intro',
        'tpl_day2_value',
        'tpl_day5_brochure',
        'tpl_day10_loyalty'
    ]);
    const AUDIENCE_SEED_TEMPLATES = Object.freeze(
        SEED_TEMPLATES.filter((tpl) => tpl.id.indexOf('tpl_expo_') === 0 || tpl.id.indexOf('tpl_re_') === 0)
    );

    // Only untouched legacy default copy is upgraded; user-edited templates stay intact.
    const LEGACY_SEED_TEXTS = Object.freeze({
        tpl_day0_intro: 'Hi {FirstName}, great meeting you. I work with businesses like {Company} on WhatsApp follow-ups and customer retention. {NoteContext}',
        tpl_day2_value: 'Hi {FirstName}, sharing a quick idea for {Company} — we help teams reply faster and close more repeat orders. Worth a 5-minute call? {NoteContext}',
        tpl_day5_brochure: 'Hi {FirstName}, attaching our short brochure for {Company}. It covers pricing and quick setup. Let me know if I should send it across. {NoteContext}',
        tpl_day10_loyalty: 'Hi {FirstName}, following up for {Company} with a limited loyalty offer for this month. Happy to share details if useful. {NoteContext}'
    });

    const FREE_EMAIL_DOMAINS = Object.freeze([
        'gmail.com', 'googlemail.com', 'yahoo.com', 'yahoo.co.in', 'yahoo.in',
        'ymail.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com',
        'rediffmail.com', 'icloud.com', 'me.com', 'mac.com', 'protonmail.com',
        'proton.me', 'aol.com', 'mail.com', 'zoho.com', 'gmx.com'
    ]);

    function cleanLine(value) {
        if (typeof value !== 'string') return '';
        return value.replace(/\s+/g, ' ').trim();
    }

    function splitLines(value) {
        if (typeof value !== 'string') return [];
        return value.replace(/\r\n/g, '\n').split('\n').map((line) => line.trim()).filter(Boolean);
    }

    function repairTrailingPipeDigit(value) {
        // OCR often renders a trailing "|" separator as the digit "1".
        // A valid Indian mobile has 10 digits after an optional +91/0 prefix;
        // drop a lone trailing 1 instead of shifting the last-10 slice.
        return String(value || '').replace(/(^|[^\d])((?:\+?91|0)?[6-9]\d{9})1(?!\d)/g, '$1$2');
    }

    function normalizePhoneDigits(value) {
        if (typeof value !== 'string' && typeof value !== 'number') return '';
        const raw = String(value);
        const digits = repairTrailingPipeDigit(raw.replace(/\D/g, ''));
        if (!digits) return '';
        return digits.length > 10 ? digits.slice(-10) : digits;
    }

    function cleanPhoneNoise(line) {
        // Only repair OCR letter noise inside digit-bearing alphanumeric runs.
        // Rewriting words like "Hotline" turns labels into spurious phone digits.
        // Pipe is a visual separator on cards, never an OCR stand-in for "1".
        return String(line || '').replace(/[0-9OoIl]+/g, (run) => {
            if (!/\d/.test(run)) return run;
            return run
                .replace(/[Oo]/g, '0')
                .replace(/[lI]/g, '1');
        });
    }

    function formatLandline(digits) {
        const d = String(digits || '').replace(/\D/g, '');
        if (!d) return '';
        if (d.length === 11) return `${d.slice(0, 3)}-${d.slice(3)}`;
        if (d.length === 12) return `${d.slice(0, 4)}-${d.slice(4)}`;
        if (d.length === 10) return `${d.slice(0, 3)}-${d.slice(3)}`;
        return d;
    }

    function isPhoneKeywordLine(line) {
        return /(?:^|[^a-z])(wa|whatsapp|wapp|mob|mobile|tel|telephone|off|office|fax|phone|ph|landline|call|contact)(?:[^a-z]|$)/i.test(line);
    }

    function lineTag(line, kind) {
        const text = String(line || '');
        if (/(?:^|[^a-z])(wa|whatsapp|wapp)(?:[^a-z]|$)/i.test(text)) return 'whatsapp';
        if (/(?:^|[^a-z])(tel|telephone|off|office|fax)(?:[^a-z]|$)/i.test(text)) return 'office';
        return kind === 'landline' ? 'office' : 'call';
    }

    function extractPhones(lines) {
        const phones = [];
        const seen = new Map();

        const pushPhone = (number, type) => {
            const key = number.replace(/\D/g, '');
            if (!key) return;
            if (seen.has(key)) {
                const existing = phones[seen.get(key)];
                if (existing && type === 'whatsapp') existing.type = 'whatsapp';
                return;
            }
            seen.set(key, phones.length);
            phones.push({ number, type });
        };

        for (const line of lines) {
            const cleaned = cleanPhoneNoise(line);
            const digitStream = cleaned.replace(/\D/g, '');
            if (digitStream.length < 10) continue;
            if (isGstinOnlyLine(line)) continue;

            const compact = repairTrailingPipeDigit(
                cleaned.replace(/[\s\-().]/g, '').replace(/[^\d+]/g, '')
            );
            const mobileRegex = /(?:\+?91|0)?([6-9]\d{9})(?!\d)/g;
            let rest = compact;
            let matched = false;
            let match;
            while ((match = mobileRegex.exec(compact)) !== null) {
                const number = match[1];
                pushPhone(number, lineTag(line, 'mobile'));
                rest = rest.replace(match[0], ' ');
                matched = true;
            }

            if (!isPhoneKeywordLine(line) && !matched && !/[+0-9]/.test(line)) continue;
            const landlineRegex = /(0[1-9]\d{8,10})(?!\d)/g;
            let lmatch;
            while ((lmatch = landlineRegex.exec(rest)) !== null) {
                pushPhone(formatLandline(lmatch[1]), lineTag(line, 'landline'));
            }
        }

        if (!phones.some((p) => p.type === 'whatsapp')) {
            const firstMobile = phones.find((p) => p.number.replace(/\D/g, '').length === 10 && /^[6-9]/.test(p.number));
            if (firstMobile) firstMobile.type = 'whatsapp';
        }
        return phones;
    }

    function isGstinOnlyLine(line) {
        const text = cleanLine(line);
        const gstin = /\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/i.exec(text);
        if (!gstin) return false;
        const rest = text.replace(gstin[0], '').replace(/gstin|gst|no\.?|:/gi, '').trim();
        return rest.length === 0;
    }

    function extractEmail(lines) {
        for (const line of lines) {
            const match = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.exec(line);
            if (match) return match[0].trim().toLowerCase();
        }
        return '';
    }

    function extractGstin(lines) {
        for (const line of lines) {
            const cleaned = cleanLine(line).toUpperCase();
            const match = /\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/.exec(cleaned);
            if (match) return match[0];
        }
        return '';
    }

    function extractWebsite(lines, email) {
        for (const line of lines) {
            if (/\bgstin\b/i.test(line)) continue;
            const withoutEmail = email ? line.replace(email, ' ').replace(new RegExp(email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), ' ') : line;
            const regex = /(?:https?:\/\/)?(?:www\.)?[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z]{2,})+(?:\/[^\s,;]*)?/ig;
            let match;
            while ((match = regex.exec(withoutEmail)) !== null) {
                const candidate = match[0].replace(/[.,;:)]+$/, '').trim().toLowerCase();
                if (!candidate || candidate.includes('@')) continue;
                if (/\b(pvt|ltd|llp|inc|co)\.?$/i.test(candidate)) continue;
                if (!/(?:www\.|https?:\/\/|\.(?:com|in|co\.in|net|org|io|ai|biz|info|shop|store|online|site|tech|xyz|me|app|dev|pro|co)(?:\/|$))/i.test(candidate)) continue;
                return candidate;
            }
        }
        return '';
    }

    const ADDRESS_KEYWORDS = /\b(road|rd|street|st\.?|lane|ln|nagar|colony|estate|industrial|midc|gidc|floor|flr|building|bldg|shop|office|plot|sector|phase|block|opp|near|market|complex|tower|chawl|house|survey|village|vill|taluka|taluk|district|dist|post|p\.?o\.?|marg|path|park|society|chambers|plaza|centre|center|hub|branch|unit|gala|room|flat|apartment|apt|no\.?|mumbai|thane|pune|delhi|bengaluru|bangalore|chennai|kolkata|hyderabad|ahmedabad)\b/i;

    function extractPinAndCity(lines) {
        let pin = '';
        let city = '';
        for (const line of lines) {
            if (isGstinLine(line)) continue;
            const phoneDigits = line.replace(/\D/g, '');
            const stripline = line.replace(/\b\d{10,13}\b/g, ' ');
            const match = /\b([1-9]\d{5})\b/.exec(stripline);
            if (!match) continue;
            const candidatePin = match[1];
            if (phoneDigits.includes(candidatePin) && /\d{10,}/.test(phoneDigits)) continue;
            if (isPhoneKeywordLine(line)) continue;
            pin = candidatePin;
            const before = line.slice(0, match.index).replace(/pin\s*-?\s*code|pin\s*-?\s*|pincode/gi, '').replace(/[,\-–—|/]+$/g, '').trim();
            const after = line.slice(match.index + match[0].length).replace(/pin\s*-?\s*code|pin\s*-?\s*|pincode/gi, '').replace(/^[,\-–—|/]+/g, '').trim();
            const source = /[a-z]/i.test(before) ? before : (/[a-z]/i.test(after) ? after : '');
            if (source) {
                const parts = source.split(',').map((part) => part.trim()).filter(Boolean);
                city = parts.length > 1 ? parts[parts.length - 1] : parts[0];
                city = cleanLine(city.replace(/\b(pin|pincode|pin code)\b/gi, ''));
            }
            if (pin) break;
        }
        return { pin, city };
    }

    function isGstinLine(line) {
        return /\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b/i.test(line);
    }

    function isAddressLine(line, pin) {
        const text = cleanLine(line);
        if (!text) return false;
        if (isGstinLine(text)) return false;
        if (ADDRESS_KEYWORDS.test(text)) return true;
        if (/\d+(?:st|nd|rd|th)?\s*floor/i.test(text)) return true;
        if (pin && text.includes(pin) && !isPhoneKeywordLine(text)) return true;
        return false;
    }

    function isContactOnlyLine(line, email, website) {
        const text = cleanLine(line);
        if (!text) return true;
        if (isGstinLine(text)) return true;
        if (email && text.toLowerCase().includes(email)) return true;
        if (website && text.toLowerCase().includes(website)) return true;
        const digits = cleanPhoneNoise(text).replace(/\D/g, '');
        if (isPhoneKeywordLine(text) && digits.length >= 10) return true;
        const letters = (text.match(/[A-Za-z]/g) || []).length;
        if (digits.length >= 10 && letters <= 2) return true;
        return false;
    }

    const COMPANY_SUFFIX = /\b(pvt|private|ltd|limited|llp|inc|incorporated|corp|corporation|company|co\.?|enterprises?|traders?|trading|solutions?|diagnostics?|industries?|industrial|technologies|technology|tech|systems?|services?|agencies|agency|associates|group|labs?|pharma|pharmaceuticals?|logistics|motors?|hardware|tools?|exports?|imports?|mills?|stores?|steels?|plastics?|textiles?|papers?|automation|consulting|consultants?|works|infra|projects?|builders?|constructions?|medical|clinic|hospital|foods?|beverages?|hotels?|resorts?|distributors?|suppliers?|retail(?:ers?)?|wholesale(?:rs?)?|showrooms?|supermarkets?|marts?|overseas|marketing|digital|media|studio|printers?|packaging|electricals?|electronics?|auto|spares?|fintech|ventures?|holdings?|international)\b/i;

    const ROLE_PATTERN = /\b(ceo|cto|cfo|coo|cmo|vp|vice president|managing director|director|founder|co-founder|partner|proprietor|owner|general manager|sales manager|marketing manager|manager|head|president|chairman|secretary|treasurer|architect|engineer|consultant|doctor|advocate|accountant|superintendent|principal|officer|executive)\b/i;

    function looksLikeRoleLine(line) {
        const text = cleanLine(line);
        if (!text) return false;
        if (!ROLE_PATTERN.test(text)) return false;
        if (/\b(pvt|private|ltd|limited|llp|inc|incorporated|corp|corporation)\b/i.test(text)) return false;
        return text.split(/\s+/).length <= 6;
    }

    function titleCaseWords(value) {
        return String(value || '')
            .replace(/[-_]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .split(' ')
            .filter(Boolean)
            .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
            .join(' ');
    }

    function inferCompanyFromEmail(email) {
        if (!email || !email.includes('@')) return '';
        const domain = email.split('@').pop().toLowerCase().replace(/^www\./, '');
        if (!domain || FREE_EMAIL_DOMAINS.includes(domain)) return '';
        const labels = domain.split('.').filter(Boolean);
        if (labels.length < 2) return '';
        const multiPartTlds = ['co.in', 'co.uk', 'com.au', 'co.jp', 'org.in', 'net.in', 'ac.in', 'gov.in'];
        let nameParts = labels.slice(0, -1);
        const lastTwo = labels.slice(-2).join('.');
        if (multiPartTlds.includes(lastTwo)) nameParts = labels.slice(0, -2);
        if (nameParts.length === 0) return '';
        const base = labels.slice(0, labels.length - (multiPartTlds.includes(labels.slice(-2).join('.')) ? 2 : 1)).join('.');
        const candidate = base || nameParts.join('.');
        if (!candidate || FREE_EMAIL_DOMAINS.includes(candidate)) return '';
        return titleCaseWords(candidate);
    }

    function looksLikePersonName(line) {
        const text = cleanLine(line).replace(/^(mr|mrs|ms|dr|shri|smt)\.?\s+/i, '');
        if (!text || /\d/.test(text)) return '';
        if (/[@/]|www\.|\.(com|in|net|org)\b/i.test(text)) return '';
        if (!/^[A-Za-z][A-Za-z.'-]*(?:\s+[A-Za-z][A-Za-z.'-]*){0,4}$/.test(text)) return '';
        const words = text.split(/\s+/);
        if (words.length < 1 || words.length > 5) return '';
        if (COMPANY_SUFFIX.test(text) || ROLE_PATTERN.test(text)) return '';
        return text;
    }

    function parseIndianVisitingCard(frontText, backText) {
        const frontLines = splitLines(frontText == null ? '' : String(frontText));
        const backLines = splitLines(backText == null ? '' : String(backText));
        const allLines = frontLines.concat(backLines);

        const phones = extractPhones(allLines);
        const email = extractEmail(allLines);
        const gstin = extractGstin(allLines);
        const website = extractWebsite(allLines, email);
        const { pin, city } = extractPinAndCity(allLines);

        const frontContactKeys = new Set();
        const addressParts = [];
        const identityCandidates = [];
        const companyLines = new Set();

        frontLines.forEach((line) => {
            const cleaned = cleanLine(line);
            if (!cleaned) return;
            frontContactKeys.add(cleaned.toLowerCase());
        });

        const addressSeen = new Set();
        for (const line of allLines) {
            if (isContactOnlyLine(line, email, website)) continue;
            if (!isAddressLine(line, pin)) continue;
            const cleaned = cleanLine(line);
            const key = cleaned.toLowerCase();
            if (!cleaned || addressSeen.has(key)) continue;
            addressSeen.add(key);
            addressParts.push(cleaned);
        }
        const address = addressParts.join('\n');

        for (const line of frontLines) {
            if (isContactOnlyLine(line, email, website)) continue;
            if (isAddressLine(line, pin)) continue;
            if (pin && line.includes(pin) && !ADDRESS_KEYWORDS.test(line)) continue;
            const parts = line.split(/\s*[|•]\s*/).map((p) => p.trim()).filter(Boolean);
            for (const part of parts) {
                if (isContactOnlyLine(part, email, website)) continue;
                if (isAddressLine(part, pin)) continue;
                if (looksLikeRoleLine(part)) {
                    identityCandidates.push(part);
                } else if (COMPANY_SUFFIX.test(part)) {
                    companyLines.add(part);
                } else {
                    identityCandidates.push(part);
                }
            }
        }

        let role = '';
        let name = '';
        const remaining = [];
        for (let line of identityCandidates) {
            const trimmed = cleanLine(line);
            if (!trimmed) continue;
            const roleSplit = /^(.*?)[,|–—-]\s*(.+)$/.exec(trimmed);
            if (roleSplit && ROLE_PATTERN.test(roleSplit[2]) && !ROLE_PATTERN.test(roleSplit[1])) {
                const maybeName = looksLikePersonName(roleSplit[1]);
                if (!role && !name && maybeName) name = maybeName;
                if (!role) role = cleanLine(roleSplit[2]);
                continue;
            }
            if (!role && ROLE_PATTERN.test(trimmed) && trimmed.split(/\s+/).length <= 6) {
                role = trimmed;
                continue;
            }
            remaining.push(trimmed);
        }

        let company = '';
        if (companyLines.size > 0) {
            company = Array.from(companyLines)[0];
        }

        if (!name) {
            const scored = remaining
                .map((line, index) => {
                    const candidate = looksLikePersonName(line);
                    if (!candidate) return null;
                    let score = 1;
                    const words = candidate.split(/\s+/);
                    if (words.length >= 2 && words.length <= 3) score += 3;
                    else if (words.length === 1) score -= 1;
                    if (/^[A-Z][a-z]+(?:\s+[A-Z][a-z]+)+$/.test(candidate)) score += 2;
                    if (candidate === candidate.toUpperCase() && candidate.length > 3) score -= 2;
                    score += Math.max(0, index) * 0.01;
                    return { candidate, score };
                })
                .filter(Boolean)
                .sort((a, b) => b.score - a.score);
            if (scored.length > 0) name = scored[0].candidate;
        }

        if (!role) {
            for (const line of remaining) {
                if (line === name) continue;
                const titleMatch = ROLE_PATTERN.exec(line);
                if (titleMatch) {
                    role = cleanLine(line);
                    break;
                }
            }
        }

        if (!company && email) {
            company = inferCompanyFromEmail(email);
        }

        return {
            name: name || '',
            role: role || '',
            company: company || '',
            phones,
            email,
            website,
            gstin,
            address,
            city: city || '',
            pin: pin || ''
        };
    }

    function mergeOcrLeadIntoCard(parsed, ocrLead) {
        const base = parsed && typeof parsed === 'object' ? parsed : {};
        const lead = ocrLead && typeof ocrLead === 'object' ? ocrLead : {};
        const out = {
            name: cleanLine(String(base.name || '')),
            role: cleanLine(String(base.role || '')),
            company: cleanLine(String(base.company || '')),
            phones: Array.isArray(base.phones)
                ? base.phones
                    .map((phone) => ({
                        number: cleanLine(String(phone && phone.number ? phone.number : '')),
                        type: phone && phone.type ? phone.type : 'whatsapp'
                    }))
                    .filter((phone) => phone.number)
                : [],
            email: cleanLine(String(base.email || '')).toLowerCase(),
            website: cleanLine(String(base.website || '')),
            gstin: cleanLine(String(base.gstin || '')).toUpperCase(),
            address: typeof base.address === 'string' ? base.address : '',
            city: cleanLine(String(base.city || '')),
            pin: cleanLine(String(base.pin || ''))
        };

        const name = cleanLine(String(lead.name || lead.Name || ''));
        if (name) out.name = name;
        const email = cleanLine(String(lead.email || lead.Email || '')).toLowerCase();
        if (email) out.email = email;
        const company = cleanLine(String(lead.company || lead.Business || ''));
        if (company) out.company = company;

        const phoneRaw = cleanLine(String(lead.phone || lead.Phone || ''));
        if (phoneRaw) {
            const extracted = extractPhones([phoneRaw]);
            const primary = extracted[0] || { number: phoneRaw, type: 'whatsapp' };
            const primaryKey = normalizePhoneDigits(primary.number);
            const extras = out.phones.filter((phone) => normalizePhoneDigits(phone.number) !== primaryKey);
            out.phones = normalizePhoneList([{ number: primary.number, type: primary.type }].concat(extras));
        } else if (out.phones.length > 0) {
            out.phones = normalizePhoneList(out.phones);
        }

        return out;
    }

    // ── Duplicate detection ────────────────────────────────────────────────
    function leadPhoneNumbers(lead) {
        if (!lead || typeof lead !== 'object') return [];
        const list = [];
        if (Array.isArray(lead.phones)) {
            for (const phone of lead.phones) {
                if (phone && typeof phone === 'object' && phone.number) list.push(String(phone.number));
                else if (typeof phone === 'string') list.push(phone);
            }
        }
        if (lead.phone) list.push(String(lead.phone));
        if (lead.Phone) list.push(String(lead.Phone));
        return list;
    }

    function leadEmailKey(lead) {
        if (!lead || typeof lead !== 'object') return '';
        return cleanLine(String(lead.email || lead.Email || '')).toLowerCase();
    }

    function findDuplicateLead(draft, existingLeads) {
        const list = Array.isArray(existingLeads) ? existingLeads : [];
        const draftPhones = new Set(
            leadPhoneNumbers(draft)
                .map(normalizePhoneDigits)
                .filter((value) => value.length >= 7)
        );
        const draftEmail = leadEmailKey(draft);

        for (const existing of list) {
            if (!existing || typeof existing !== 'object') continue;
            const existingEmail = leadEmailKey(existing);
            if (draftEmail && existingEmail && draftEmail === existingEmail) {
                return existing;
            }
            const existingPhones = leadPhoneNumbers(existing)
                .map(normalizePhoneDigits)
                .filter((value) => value.length >= 7);
            for (const phone of existingPhones) {
                if (draftPhones.has(phone)) return existing;
            }
        }
        return null;
    }

    // ── Templates ──────────────────────────────────────────────────────────
    function firstNameFromLead(lead) {
        const name = cleanLine(String((lead && (lead.name || lead.Name)) || ''));
        if (!name) return 'there';
        return name.split(/\s+/)[0];
    }

    function parseOutreachContext(lead) {
        const data = lead && typeof lead === 'object' ? lead : {};
        const context = {
            event: cleanLine(String(data.event || data.Event || '')),
            hook: cleanLine(String(data.hook || data.Hook || '')),
            proof: cleanLine(String(data.proof || data.Proof || '')),
            jobTitle: cleanLine(String(data.role || data.Role || data.jobTitle || data.JobTitle || data.designation || ''))
        };
        const noteLines = String(data.note || data.Notes || data.noteContext || '').split(/\r?\n/);
        for (const line of noteLines) {
            const match = line.match(/^\s*(event|hook|proof)\s*:\s*(.+?)\s*$/i);
            if (!match) continue;
            const key = match[1].toLowerCase();
            if (!context[key]) context[key] = cleanLine(match[2]);
        }
        return context;
    }

    function primaryLeadPhone(lead) {
        const data = lead && typeof lead === 'object' ? lead : {};
        if (Array.isArray(data.phones)) {
            const preferred = data.phones.find((phone) => phone && phone.type === 'whatsapp' && phone.number)
                || data.phones.find((phone) => phone && (phone.number || typeof phone === 'string'));
            if (preferred) return cleanLine(String(preferred.number || preferred));
        }
        return cleanLine(String(data.phone || data.Phone || ''));
    }

    function resolveOutreachValues(lead, options) {
        const data = lead && typeof lead === 'object' ? lead : {};
        const opts = options && typeof options === 'object' ? options : {};
        const parsed = parseOutreachContext(data);
        const hasOption = (key) => Object.prototype.hasOwnProperty.call(opts, key) && typeof opts[key] === 'string';
        const leadValue = (keys, fallback) => {
            for (const key of keys) {
                if (typeof data[key] === 'string' && data[key].trim()) return cleanLine(data[key]);
            }
            return fallback;
        };
        const contextValue = (optionKey, contextKey, leadKeys) => {
            if (hasOption(optionKey)) return cleanLine(opts[optionKey]);
            return leadValue(leadKeys, parsed[contextKey] || '');
        };
        const firstName = firstNameFromLead(data);
        const company = leadValue(['company', 'Company', 'Business', 'business'], 'your business');
        return {
            FirstName: firstName,
            Name: firstName,
            Company: company,
            Business: company,
            NoteContext: cleanLine(String(data.note || data.Notes || data.noteContext || '')),
            JobTitle: contextValue('jobTitle', 'jobTitle', ['role', 'Role', 'jobTitle', 'JobTitle', 'designation']),
            Event: contextValue('event', 'event', ['event', 'Event']),
            Hook: contextValue('hook', 'hook', ['hook', 'Hook']),
            Proof: contextValue('proof', 'proof', ['proof', 'Proof']),
            Phone: hasOption('phone') ? cleanLine(opts.phone) : primaryLeadPhone(data),
            Email: leadValue(['email', 'Email'], hasOption('email') ? cleanLine(opts.email) : ''),
            City: leadValue(['city', 'City'], hasOption('city') ? cleanLine(opts.city) : ''),
            Niche: leadValue(['industry', 'Industry', 'Niche', 'niche'], hasOption('niche') ? cleanLine(opts.niche) : ''),
            Status: leadValue(['status', 'Status'], 'Pending'),
            FollowUpDate: leadValue(['nextFollowUp', 'FollowUpDate'], '')
        };
    }

    function tokenPattern(key) {
        return `(?:\\{\\{\\s*${key}\\s*\\}\\}|\\{\\s*${key}\\s*\\})`;
    }

    function interpolateTemplate(template, lead, options) {
        const source = String(template == null ? '' : template);
        const values = resolveOutreachValues(lead, options);
        let message = source;

        if (!values.Event) {
            message = message
                .replace(new RegExp(`\\bat\\s+${tokenPattern('event')}\\s+today\\b`, 'gi'), 'today')
                .replace(new RegExp(`\\bafter\\s+${tokenPattern('event')}`, 'gi'), 'recently')
                .replace(new RegExp(`\\bfrom\\s+${tokenPattern('event')}`, 'gi'), 'from the event')
                .replace(new RegExp(`\\bregarding\\s+${tokenPattern('event')}`, 'gi'), 'regarding the event')
                .replace(new RegExp(tokenPattern('event'), 'gi'), 'the event');
        }

        if (!values.Hook) {
            message = message
                .replace(new RegExp(`\\(\\s*${tokenPattern('hook')}\\s*\\)`, 'gi'), '')
                .replace(new RegExp(tokenPattern('hook'), 'gi'), '');
        }

        if (!values.Proof) {
            message = message
                .replace(new RegExp(`\\bfrom a fellow founder:\\s*${tokenPattern('proof')}`, 'gi'), 'from a fellow founder')
                .replace(new RegExp(`\\bquick result\\s*[-\\u2013\\u2014]\\s*${tokenPattern('proof')}`, 'gi'), 'quick result')
                .replace(new RegExp(tokenPattern('proof'), 'gi'), 'a quick example');
        }

        if (!values.JobTitle) {
            message = message.replace(new RegExp(tokenPattern('jobtitle'), 'gi'), '');
        }

        const tokenLookup = {
            firstname: values.FirstName,
            name: values.Name,
            company: values.Company,
            business: values.Business,
            notecontext: values.NoteContext,
            jobtitle: values.JobTitle,
            role: values.JobTitle,
            event: values.Event,
            hook: values.Hook,
            proof: values.Proof,
            phone: values.Phone,
            email: values.Email,
            city: values.City,
            niche: values.Niche,
            status: values.Status,
            followupdate: values.FollowUpDate
        };

        message = message.replace(/\{\{\s*([A-Za-z][A-Za-z0-9_]*)\s*\}\}|\{\s*([A-Za-z][A-Za-z0-9_]*)\s*\}/g, (_match, doubleKey, singleKey) => {
            const key = String(doubleKey || singleKey || '').toLowerCase();
            return Object.prototype.hasOwnProperty.call(tokenLookup, key) ? String(tokenLookup[key] || '') : '';
        });

        return message
            .replace(/\(\s*\)/g, '')
            .replace(/[ \t]+([,.;:!?])/g, '$1')
            .replace(/[ \t]*[-\u2013\u2014][ \t]*(?=[,.;:!?]|$)/gm, '')
            .replace(/[ \t]{2,}/g, ' ')
            .replace(/[ \t]+$/gm, '')
            .trim();
    }

    function cloneSeedTemplates() {
        return SEED_TEMPLATES.map((tpl) => Object.assign({}, tpl));
    }

    function normalizeTemplate(raw, index) {
        const tpl = raw && typeof raw === 'object' ? raw : {};
        const stepNum = Number(tpl.step);
        return {
            id: cleanLine(String(tpl.id || '')) || `tpl_${Date.now()}_${index || Math.random().toString(36).slice(2, 7)}`,
            step: Number.isFinite(stepNum) ? stepNum : 0,
            label: cleanLine(String(tpl.label || '')) || `Day ${Number.isFinite(stepNum) ? stepNum : 0}`,
            text: typeof tpl.text === 'string' ? tpl.text : ''
        };
    }

    function upgradeLegacySeedTemplate(tpl) {
        const legacyText = LEGACY_SEED_TEXTS[tpl.id];
        if (!legacyText) return tpl;
        if (String(tpl.text || '').trim() !== legacyText) return tpl;
        const seed = SEED_TEMPLATES.find((item) => item.id === tpl.id);
        if (!seed) return tpl;
        return Object.assign({}, tpl, { text: seed.text });
    }

    function appendMissingAudienceTemplates(normalized) {
        const hasLegacyDefaults = normalized.some((tpl) => LEGACY_DEFAULT_TEMPLATE_IDS.includes(tpl.id));
        const alreadyHasAudienceCatalog = normalized.some((tpl) => (
            AUDIENCE_SEED_TEMPLATES.some((seed) => seed.id === tpl.id)
        ));
        if (!hasLegacyDefaults || alreadyHasAudienceCatalog) return normalized;
        const existingIds = new Set(normalized.map((tpl) => tpl.id));
        const existingLabels = new Set(normalized.map((tpl) => String(tpl.label || '').toLowerCase()));
        const additions = AUDIENCE_SEED_TEMPLATES
            .filter((seed) => !existingIds.has(seed.id) && !existingLabels.has(seed.label.toLowerCase()))
            .map((seed) => Object.assign({}, seed));
        return additions.length > 0 ? normalized.concat(additions) : normalized;
    }

    function normalizeTemplates(list) {
        if (!Array.isArray(list) || list.length === 0) return cloneSeedTemplates();
        const normalized = list
            .map((item, index) => normalizeTemplate(item, index))
            .filter((item) => item.text || item.label)
            .map(upgradeLegacySeedTemplate);
        return normalized.length > 0 ? appendMissingAudienceTemplates(normalized) : cloneSeedTemplates();
    }

    // ── Lead normalization ─────────────────────────────────────────────────
    function normalizePhoneType(value) {
        const type = cleanLine(String(value || '')).toLowerCase();
        return type === 'call' || type === 'office' ? type : 'whatsapp';
    }

    function validateCardField(field, value) {
        const text = cleanLine(String(value || ''));
        if (!text) return false;
        if (field === 'email') {
            return /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(text);
        }
        if (field === 'phone') {
            const digits = text.replace(/\D/g, '');
            return digits.length >= 10 && digits.length <= 15;
        }
        if (field === 'name') {
            const generic = ['name', 'customer', 'company', 'contact', 'phone', 'email'];
            if (text.length < 2 || generic.includes(text.toLowerCase())) return false;
            return /^[a-zA-Z\s.'-]+$/.test(text) && /[a-zA-Z]/.test(text);
        }
        if (field === 'company') {
            const generic = ['company', 'business', 'organization', 'office', 'firm'];
            if (text.length < 2 || generic.includes(text.toLowerCase())) return false;
            return /[a-zA-Z]/.test(text);
        }
        if (field === 'role') {
            return text.length >= 2 && /[a-zA-Z]/.test(text);
        }
        return false;
    }

    function buildCardReviewValidation(draft) {
        const source = draft && typeof draft === 'object' ? draft : {};
        const phones = normalizePhoneList(source.phones || source.phone || source.Phone);
        const primaryPhone = (phones.find((phone) => phone.type === 'whatsapp') || phones[0] || {}).number || '';
        const lead = {
            name: cleanLine(String(source.name || source.Name || '')),
            email: cleanLine(String(source.email || source.Email || '')).toLowerCase(),
            phone: cleanLine(String(primaryPhone || '')),
            company: cleanLine(String(source.company || source.Business || ''))
        };
        const fields = {
            name: validateCardField('name', lead.name),
            email: validateCardField('email', lead.email),
            phone: validateCardField('phone', lead.phone),
            company: validateCardField('company', lead.company)
        };
        const confidence = (fields.name ? 25 : 0) + (fields.email ? 25 : 0) +
            (fields.phone ? 25 : 0) + (fields.company ? 25 : 0);
        const isValid = confidence > 0 && (fields.email || fields.phone || fields.name || fields.company);
        return { isValid, confidence, fields, lead };
    }

    function extractUnmappedCardLines(frontText, backText, mappedValues) {
        const lines = splitLines(frontText).concat(splitLines(backText));
        const mapped = (Array.isArray(mappedValues) ? mappedValues : [])
            .map((value) => cleanLine(String(value || '')))
            .filter(Boolean);
        if (mapped.length === 0) return lines;
        return lines.filter((line) => {
            const lower = line.toLowerCase();
            const compact = lower.replace(/\s+/g, '');
            const digits = line.replace(/\D/g, '');
            return !mapped.some((value) => {
                const valueLower = value.toLowerCase();
                const valueCompact = valueLower.replace(/\s+/g, '');
                const valueDigits = value.replace(/\D/g, '');
                if (valueLower.length >= 2 && (lower.includes(valueLower) || valueLower.includes(lower))) return true;
                if (valueCompact.length >= 3 && (compact.includes(valueCompact) || valueCompact.includes(compact))) return true;
                if (valueDigits.length >= 7 && digits.includes(valueDigits)) return true;
                return false;
            });
        });
    }

    function normalizePhoneList(rawPhones) {
        const list = Array.isArray(rawPhones) ? rawPhones : [];
        const out = [];
        const seen = new Set();
        for (const item of list) {
            let number = '';
            let type = 'whatsapp';
            if (typeof item === 'string') number = cleanLine(item);
            else if (item && typeof item === 'object') {
                number = cleanLine(String(item.number || item.phone || item.value || ''));
                type = normalizePhoneType(item.type);
            }
            if (!number) continue;
            const key = normalizePhoneDigits(number);
            if (key && seen.has(key)) continue;
            if (key) seen.add(key);
            out.push({ number, type });
        }
        // Only one primary WhatsApp number: first WhatsApp wins, extras become call.
        let sawWhatsApp = false;
        return out.map((phone) => {
            if (phone.type !== 'whatsapp') return phone;
            if (sawWhatsApp) return { number: phone.number, type: 'call' };
            sawWhatsApp = true;
            return phone;
        });
    }

    function normalizeV2Lead(raw) {
        const lead = raw && typeof raw === 'object' ? raw : {};
        const nowIso = new Date().toISOString();
        const id = cleanLine(String(lead.id || lead.ID || '')) || `lead_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const tempRaw = cleanLine(String(lead.temp || lead.temperature || 'Warm')).toLowerCase();
        const temp = tempRaw === 'hot' ? 'Hot' : tempRaw === 'cold' ? 'Cold' : 'Warm';
        const statusRaw = cleanLine(String(lead.status || lead.Status || 'Pending')).toLowerCase();
        let status = 'Pending';
        if (statusRaw === 'done' || statusRaw === 'won' || statusRaw === 'lost' || statusRaw === 'closed') status = 'Done';
        else if (statusRaw === 'contacted' || statusRaw === 'follow_up' || statusRaw === 'qualified' || statusRaw === 'new') status = statusRaw === 'new' ? 'Pending' : 'Contacted';

        let nextFollowUp = lead.nextFollowUp || lead.FollowUpDate || lead.NextFollowUpAt || null;
        if (typeof nextFollowUp === 'string') {
            const datePart = nextFollowUp.slice(0, 10);
            nextFollowUp = /^\d{4}-\d{2}-\d{2}$/.test(datePart) ? datePart : null;
        } else {
            nextFollowUp = null;
        }

        const reviewRatingSource = lead.reviewRating !== undefined && lead.reviewRating !== null
            ? lead.reviewRating
            : lead.GoogleReviewRating;
        const numericReviewRating = reviewRatingSource === '' || reviewRatingSource === null || reviewRatingSource === undefined
            ? NaN
            : Number(reviewRatingSource);
        const reviewRating = Number.isFinite(numericReviewRating)
            ? Math.max(0, Math.min(5, numericReviewRating))
            : null;

        return {
            id,
            name: cleanLine(String(lead.name || lead.Name || '')),
            role: cleanLine(String(lead.role || lead.Role || lead.jobTitle || lead.JobTitle || '')),
            company: cleanLine(String(lead.company || lead.Business || '')),
            phones: normalizePhoneList(lead.phones || lead.phone || lead.Phone),
            email: cleanLine(String(lead.email || lead.Email || '')).toLowerCase(),
            website: cleanLine(String(lead.website || '')).toLowerCase(),
            gstin: cleanLine(String(lead.gstin || '')).toUpperCase(),
            address: typeof lead.address === 'string' ? lead.address.trim() : '',
            city: cleanLine(String(lead.city || lead.City || '')),
            niche: cleanLine(String(lead.niche || lead.Niche || '')),
            industry: cleanLine(String(lead.industry || lead.Industry || lead.niche || lead.Niche || '')),
            temp,
            note: typeof lead.note === 'string' ? lead.note.trim() : (typeof lead.Notes === 'string' ? lead.Notes.trim() : ''),
            status,
            nextFollowUp,
            createdAt: cleanLine(String(lead.createdAt || lead.CreatedAt || '')) || nowIso,
            lastContacted: lead.lastContacted || lead.LastContactedAt || null,
            reviewRequestAt: cleanLine(String(lead.reviewRequestAt || lead.GoogleReviewRequestAt || '')),
            reviewRequestStatus: cleanLine(String(lead.reviewRequestStatus || lead.GoogleReviewStatus || 'NOT_REQUESTED')).toUpperCase() || 'NOT_REQUESTED',
            reviewRequestUrl: cleanLine(String(lead.reviewRequestUrl || lead.GoogleReviewUrl || '')),
            reviewRating
        };
    }

    function mapLegacyLead(raw) {
        const lead = raw && typeof raw === 'object' ? raw : {};
        const phone = cleanLine(String(lead.phone || lead.Phone || ''));
        return normalizeV2Lead({
            id: lead.id || lead.ID || '',
            name: lead.name || lead.Name || '',
            role: lead.role || lead.jobTitle || lead.JobTitle || '',
            company: lead.company || lead.Business || '',
            phones: Array.isArray(lead.phones) ? lead.phones : (phone ? [{ number: phone, type: 'whatsapp' }] : []),
            email: lead.email || lead.Email || '',
            website: lead.website || '',
            gstin: lead.gstin || '',
            address: lead.address || '',
            city: lead.city || lead.City || '',
            niche: lead.niche || lead.Niche || '',
            industry: lead.industry || lead.Industry || lead.niche || lead.Niche || '',
            temp: lead.temp || lead.temperature || 'Warm',
            note: lead.note || lead.notes || lead.Notes || '',
            status: lead.status || lead.Status || 'Pending',
            nextFollowUp: lead.nextFollowUp || lead.FollowUpDate || null,
            createdAt: lead.createdAt || lead.CreatedAt || '',
            lastContacted: lead.lastContacted || lead.LastContactedAt || null,
            reviewRequestAt: lead.reviewRequestAt || lead.GoogleReviewRequestAt || '',
            reviewRequestStatus: lead.reviewRequestStatus || lead.GoogleReviewStatus || 'NOT_REQUESTED',
            reviewRequestUrl: lead.reviewRequestUrl || lead.GoogleReviewUrl || '',
            reviewRating: lead.reviewRating !== undefined && lead.reviewRating !== null
                ? lead.reviewRating
                : lead.GoogleReviewRating
        });
    }

    // ── Storage ────────────────────────────────────────────────────────────
    function readV1ArrayFromLocalStorage() {
        if (typeof localStorage === 'undefined') return [];
        const preferredKeys = ['clienthub_leads', 'leads', 'clienthub_v1_leads', 'crm_leads', 'clienthub_crm_leads'];
        for (const key of preferredKeys) {
            try {
                const raw = localStorage.getItem(key);
                if (!raw) continue;
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed) && parsed.length > 0) return parsed;
            } catch (_err) { /* ignore */ }
        }
        try {
            for (let i = 0; i < localStorage.length; i += 1) {
                const key = localStorage.key(i);
                if (!key || key === STORAGE_KEY) continue;
                if (!/lead/i.test(key)) continue;
                const raw = localStorage.getItem(key);
                if (!raw || raw.trim().charAt(0) !== '[') continue;
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed) && parsed.length > 0) return parsed;
            }
        } catch (_err) { /* ignore */ }
        return [];
    }

    function createDefaultState() {
        return {
            leads: [],
            templates: cloneSeedTemplates(),
            lastBackupAt: null,
            newLeadsSinceBackup: 0
        };
    }

    function sanitizeState(raw) {
        const source = raw && typeof raw === 'object' ? raw : {};
        const leadsSource = Array.isArray(source.leads) ? source.leads : [];
        const lastBackupAt = typeof source.lastBackupAt === 'string' && source.lastBackupAt
            ? source.lastBackupAt
            : null;
        const newLeads = Number(source.newLeadsSinceBackup);
        return {
            leads: leadsSource.map(mapLegacyLead),
            templates: normalizeTemplates(source.templates),
            lastBackupAt,
            newLeadsSinceBackup: Number.isFinite(newLeads) && newLeads > 0 ? Math.floor(newLeads) : 0
        };
    }

    function loadState() {
        let parsed = null;
        try {
            if (typeof localStorage !== 'undefined') {
                const raw = localStorage.getItem(STORAGE_KEY);
                if (raw) parsed = JSON.parse(raw);
            }
        } catch (_err) {
            parsed = null;
        }

        if (parsed && typeof parsed === 'object') {
            return sanitizeState(parsed);
        }

        const migrated = readV1ArrayFromLocalStorage();
        const state = createDefaultState();
        if (migrated.length > 0) {
            state.leads = migrated.map(mapLegacyLead);
            state.newLeadsSinceBackup = state.leads.length;
            persistState(state);
        }
        return state;
    }

    function persistState(state) {
        try {
            if (typeof localStorage === 'undefined') return false;
            localStorage.setItem(STORAGE_KEY, JSON.stringify(sanitizeState(state)));
            return true;
        } catch (_err) {
            return false;
        }
    }

    function storageByteSize(state) {
        try {
            const json = JSON.stringify(sanitizeState(state));
            return new Blob([json]).size;
        } catch (_err) {
            return 0;
        }
    }

    // ── Backup / export / restore ──────────────────────────────────────────
    function todayDateKey(date) {
        const d = date instanceof Date ? date : new Date();
        const year = d.getFullYear();
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }

    function addDaysDateKey(days, baseDate) {
        const d = baseDate instanceof Date ? new Date(baseDate.getTime()) : new Date();
        d.setDate(d.getDate() + Number(days || 0));
        return todayDateKey(d);
    }

    function buildBackupPayload(state) {
        const clean = sanitizeState(state);
        const exportedAt = new Date().toISOString();
        return {
            app: 'ClientHub',
            schema: 2,
            exportedAt,
            lastBackupAt: exportedAt,
            newLeadsSinceBackup: 0,
            leads: clean.leads,
            templates: clean.templates
        };
    }

    function csvEscape(value) {
        const text = value == null ? '' : String(value);
        if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
        return text;
    }

    function leadCsvRow(lead) {
        const normalized = normalizeV2Lead(lead);
        const phones = normalized.phones.map((phone) => `${phone.number} (${phone.type})`).join(' | ');
        const wa = (normalized.phones.find((phone) => phone.type === 'whatsapp') || normalized.phones[0] || {}).number || '';
        return [
            normalized.name,
            normalized.role,
            normalized.company,
            phones,
            wa,
            normalized.email,
            normalized.website,
            normalized.gstin,
            normalized.address,
            normalized.city,
            normalized.industry,
            normalized.temp,
            normalized.note,
            normalized.status,
            normalized.nextFollowUp || '',
            normalized.createdAt,
            normalized.lastContacted || ''
        ].map(csvEscape).join(',');
    }

    function buildCsv(leads) {
        const headers = [
            'Name', 'Role', 'Company', 'Phones', 'WhatsApp', 'Email', 'Website',
            'GSTIN', 'Address', 'City', 'Industry', 'Temperature', 'Note',
            'Status', 'Next Follow-Up', 'Created At', 'Last Contacted'
        ];
        const rows = (Array.isArray(leads) ? leads : []).map(leadCsvRow);
        return '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
    }

    function parseRestorePayload(payload) {
        let source = payload;
        if (typeof payload === 'string') {
            try { source = JSON.parse(payload); } catch (_err) { return null; }
        }
        if (Array.isArray(source)) {
            return { leads: source.map(mapLegacyLead), templates: null };
        }
        if (!source || typeof source !== 'object') return null;
        const leadsSource = Array.isArray(source.leads)
            ? source.leads
            : (Array.isArray(source.leadsData) ? source.leadsData : []);
        const leads = leadsSource.map(mapLegacyLead);
        let templates = null;
        if (Array.isArray(source.templates) && source.templates.length > 0) {
            templates = normalizeTemplates(source.templates);
        }
        return { leads, templates };
    }

    function inspectRestorePayload(payload, existingLeads) {
        const parsed = parseRestorePayload(payload);
        if (!parsed) return { valid: false, error: 'Invalid backup file.' };
        const existing = Array.isArray(existingLeads) ? existingLeads : [];
        let newCount = 0;
        let duplicateCount = 0;
        const working = existing.slice();
        for (const lead of parsed.leads) {
            if (findDuplicateLead(lead, working)) {
                duplicateCount += 1;
            } else {
                newCount += 1;
                working.push(lead);
            }
        }
        return {
            valid: true,
            leads: parsed.leads,
            templates: parsed.templates,
            totalCount: parsed.leads.length,
            newCount,
            duplicateCount,
            templateCount: parsed.templates ? parsed.templates.length : 0
        };
    }

    function mergeRestoredLeads(existingLeads, incomingLeads) {
        const working = (Array.isArray(existingLeads) ? existingLeads : []).slice();
        let added = 0;
        let skipped = 0;
        for (const lead of (Array.isArray(incomingLeads) ? incomingLeads : []).map(mapLegacyLead)) {
            if (findDuplicateLead(lead, working)) {
                skipped += 1;
                continue;
            }
            working.push(lead);
            added += 1;
        }
        return { leads: working, added, skipped };
    }

    function mergeTemplates(existingTemplates, incomingTemplates) {
        const existing = normalizeTemplates(existingTemplates);
        if (!Array.isArray(incomingTemplates) || incomingTemplates.length === 0) return existing;
        const incoming = incomingTemplates.map((item, index) => normalizeTemplate(item, index));
        const ids = new Set(existing.map((item) => item.id));
        const labels = new Set(existing.map((item) => item.label.toLowerCase()));
        const merged = existing.slice();
        for (const tpl of incoming) {
            if (ids.has(tpl.id) || labels.has(tpl.label.toLowerCase())) continue;
            merged.push(tpl);
            ids.add(tpl.id);
            labels.add(tpl.label.toLowerCase());
        }
        return merged.sort((a, b) => a.step - b.step);
    }

    function buildWhatsAppUrl(lead, message) {
        const normalized = normalizeV2Lead(lead);
        const primary = normalized.phones.find((phone) => phone.type === 'whatsapp') || normalized.phones[0];
        const digits = primary ? normalizePhoneDigits(primary.number) : '';
        if (digits.length !== 10) return '';
        return `https://wa.me/91${digits}?text=${encodeURIComponent(String(message || ''))}`;
    }

    const api = {
        STORAGE_KEY,
        SEED_TEMPLATES,
        FREE_EMAIL_DOMAINS,
        parseIndianVisitingCard,
        mergeOcrLeadIntoCard,
        findDuplicateLead,
        normalizePhoneDigits,
        interpolateTemplate,
        parseOutreachContext,
        resolveOutreachValues,
        firstNameFromLead,
        cloneSeedTemplates,
        normalizeTemplate,
        normalizeTemplates,
        normalizePhoneList,
        validateCardField,
        buildCardReviewValidation,
        extractUnmappedCardLines,
        normalizeV2Lead,
        mapLegacyLead,
        createDefaultState,
        sanitizeState,
        loadState,
        persistState,
        storageByteSize,
        todayDateKey,
        addDaysDateKey,
        buildBackupPayload,
        buildCsv,
        parseRestorePayload,
        inspectRestorePayload,
        mergeRestoredLeads,
        mergeTemplates,
        buildWhatsAppUrl
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
    globalScope.ClientHubV2 = api;
})(typeof window !== 'undefined' ? window : globalThis);
