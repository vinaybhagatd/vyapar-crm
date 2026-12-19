/**
 * ClientHub Google Reviews integration
 *
 * This helper intentionally keeps Google credentials out of lead data. A business
 * owner can configure a Google Maps or place review URL, then ClientHub provides
 * review links, review-request messages, manual import, and local summaries.
 */

(function (globalScope) {
    'use strict';

    const CONFIG_KEY = 'clienthub_google_reviews_config';
    const REVIEWS_KEY = 'clienthub_google_reviews';

    function cleanText(value) {
        return typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
    }

    function getStorage(storage) {
        if (storage) return storage;
        if (typeof localStorage !== 'undefined') return localStorage;
        return null;
    }

    function loadConfig(storage) {
        const target = getStorage(storage);
        if (!target) return {};
        try {
            const parsed = JSON.parse(target.getItem(CONFIG_KEY) || '{}');
            return parsed && typeof parsed === 'object' ? parsed : {};
        } catch (_err) {
            return {};
        }
    }

    function saveConfig(config, storage) {
        const target = getStorage(storage);
        const safe = {
            businessName: cleanText(config && (config.businessName || config.name)),
            placeId: cleanText(config && (config.placeId || config.placeID)),
            googleMapsUrl: cleanText(config && (config.googleMapsUrl || config.mapsUrl || config.url))
        };
        if (target) {
            target.setItem(CONFIG_KEY, JSON.stringify(safe));
        }
        return safe;
    }

    function loadReviews(storage) {
        const target = getStorage(storage);
        if (!target) return [];
        try {
            const parsed = JSON.parse(target.getItem(REVIEWS_KEY) || '[]');
            return Array.isArray(parsed) ? parsed.map(normalizeReview) : [];
        } catch (_err) {
            return [];
        }
    }

    function saveReviews(reviews, storage) {
        const target = getStorage(storage);
        const safe = Array.isArray(reviews) ? reviews.map(normalizeReview) : [];
        if (target) {
            target.setItem(REVIEWS_KEY, JSON.stringify(safe));
        }
        return safe;
    }

    function buildGoogleReviewUrl(config) {
        const cfg = config && typeof config === 'object' ? config : {};
        const placeId = cleanText(cfg.placeId || cfg.placeID);
        const mapsUrl = cleanText(cfg.googleMapsUrl || cfg.mapsUrl || cfg.url);
        const businessName = cleanText(cfg.businessName || cfg.name);

        if (placeId) {
            return `https://search.google.com/local/writereview?placeid=${encodeURIComponent(placeId)}`;
        }
        if (mapsUrl) {
            return mapsUrl;
        }
        if (businessName) {
            return `https://www.google.com/search?q=${encodeURIComponent(businessName + ' Google reviews')}`;
        }
        return '';
    }

    let reviewIdSequence = 0;

    function buildReviewId(nowIso) {
        const digits = String(nowIso || '').replace(/[^0-9]/g, '');
        const stamp = digits ? digits.slice(0, 17).padEnd(17, '0') : String(Date.now()).padEnd(17, '0');
        reviewIdSequence += 1;
        const sequence = reviewIdSequence.toString(36);
        const entropy = Math.random().toString(36).slice(2, 8).padEnd(6, '0');
        return `review_${stamp}_${sequence}_${entropy}`;
    }

    function normalizeReview(review, options) {
        const src = review && typeof review === 'object' ? review : {};
        const opts = options && typeof options === 'object' ? options : {};
        const nowIso = typeof opts.nowIso === 'string' && opts.nowIso
            ? opts.nowIso
            : new Date().toISOString();
        const numericRating = Number(src.Rating || src.rating || src.starRating || src.stars);
        const rating = Number.isFinite(numericRating)
            ? Math.max(1, Math.min(5, Math.round(numericRating)))
            : 0;

        return {
            ID: cleanText(src.ID || src.id) || buildReviewId(nowIso),
            LeadId: cleanText(src.LeadId || src.leadId || ''),
            Author: cleanText(src.Author || src.author || src.reviewerName),
            Rating: rating,
            Text: cleanText(src.Text || src.text || src.comment),
            Date: cleanText(src.Date || src.date || src.reviewDate),
            Status: ['PENDING', 'RESPONDED', 'RESOLVED'].includes(
                cleanText(src.Status || src.status).toUpperCase()
            ) ? cleanText(src.Status || src.status).toUpperCase() : 'PENDING',
            Url: cleanText(src.Url || src.url),
            CreatedAt: cleanText(src.CreatedAt || src.createdAt) || nowIso,
            UpdatedAt: nowIso
        };
    }

    function calculateReviewSummary(reviews) {
        const list = Array.isArray(reviews) ? reviews.filter((item) => item && typeof item === 'object') : [];
        let ratingTotal = 0;
        let ratedCount = 0;
        let pendingCount = 0;
        let negativeCount = 0;

        list.forEach((review) => {
            const rating = Number(review.Rating || review.rating);
            if (rating >= 1 && rating <= 5) {
                ratingTotal += rating;
                ratedCount += 1;
                if (rating <= 2) negativeCount += 1;
            }
            if (String(review.Status || 'PENDING').toUpperCase() === 'PENDING') {
                pendingCount += 1;
            }
        });

        return {
            total: list.length,
            ratedCount,
            average: ratedCount ? Number((ratingTotal / ratedCount).toFixed(1)) : 0,
            pendingCount,
            negativeCount
        };
    }

    function buildReviewRequestMessage(lead, config) {
        const person = cleanText(lead && (lead.Name || lead.name));
        const business = cleanText(lead && (lead.Business || lead.business || lead.company));
        const cfg = config && typeof config === 'object' ? config : {};
        const reviewUrl = buildGoogleReviewUrl(cfg);
        const greeting = person ? `Hi ${person},` : 'Hi,';
        const context = business ? ` Thank you for choosing ${business}.` : ' Thank you for choosing us.';
        const urlPart = reviewUrl ? ` Please share your feedback here: ${reviewUrl}` : ' Please share your Google review whenever convenient.';
        return `${greeting}${context} We would appreciate a genuine review of your experience.${urlPart}`;
    }

    function buildReviewRequestWhatsAppUrl(lead, config, defaultCountryCode) {
        const rawPhone = cleanText(lead && (lead.Phone || lead.phone));
        const digits = rawPhone.replace(/[^0-9]/g, '');
        if (!digits) return '';
        const countryCode = cleanText(defaultCountryCode).replace(/[^0-9]/g, '') || '91';
        const phone = digits.startsWith(countryCode) ? digits : countryCode + digits;
        const message = buildReviewRequestMessage(lead, config);
        return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
    }

    function parseReviewImport(text) {
        if (typeof text !== 'string' || !text.trim()) {
            throw new Error('Paste or import review JSON data first.');
        }
        const parsed = JSON.parse(text);
        const rawList = Array.isArray(parsed)
            ? parsed
            : (parsed && Array.isArray(parsed.reviews) ? parsed.reviews : null);
        if (!rawList) throw new Error('Review JSON must be an array or contain a "reviews" array.');
        return rawList.map(normalizeReview);
    }

    const api = {
        CONFIG_KEY,
        REVIEWS_KEY,
        loadConfig,
        saveConfig,
        loadReviews,
        saveReviews,
        normalizeReview,
        calculateReviewSummary,
        buildGoogleReviewUrl,
        getGoogleReviewUrl: buildGoogleReviewUrl,
        buildReviewRequestMessage,
        buildReviewRequestWhatsAppUrl,
        parseReviewImport
    };

    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    globalScope.ClientHubGoogleReviews = api;
})(typeof window !== 'undefined' ? window : globalThis);
