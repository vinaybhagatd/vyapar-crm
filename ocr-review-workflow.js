/**
 * ClientHub
 * Phase 5.3 - Validation Summary, Confidence Thresholds & Manual Review Flags
 */

(function (globalScope) {
    'use strict';

    const DEFAULT_REVIEW_THRESHOLDS = Object.freeze({
        highConfidenceThreshold: 85,
        minConfidenceThreshold: 60
    });

    const REVIEW_TIERS = Object.freeze({
        AUTO_READY: 'AUTO_READY',
        REVIEW_RECOMMENDED: 'REVIEW_RECOMMENDED',
        MANUAL_REQUIRED: 'MANUAL_REQUIRED'
    });

    function cleanText(value) {
        if (typeof value !== 'string') return '';
        return value.trim().replace(/\s+/g, ' ');
    }

    function evaluateReviewWorkflow(validation, lead, options) {
        const val = validation && typeof validation === 'object' ? validation : {};
        const fieldsObj = val.fields && typeof val.fields === 'object' ? val.fields : {};
        const leadObj = lead && typeof lead === 'object' ? lead : {};
        const opts = options && typeof options === 'object' ? options : {};

        const highThreshold = typeof opts.highConfidenceThreshold === 'number' && Number.isFinite(opts.highConfidenceThreshold)
            ? opts.highConfidenceThreshold
            : DEFAULT_REVIEW_THRESHOLDS.highConfidenceThreshold;
        const minThreshold = typeof opts.minConfidenceThreshold === 'number' && Number.isFinite(opts.minConfidenceThreshold)
            ? opts.minConfidenceThreshold
            : DEFAULT_REVIEW_THRESHOLDS.minConfidenceThreshold;

        const confidence = typeof val.confidence === 'number' && Number.isFinite(val.confidence)
            ? Math.max(0, Math.min(100, val.confidence))
            : 0;
        const isValid = Boolean(val.isValid);

        const fieldKeys = ['name', 'email', 'phone', 'company'];
        const passedFields = [];
        const failedFields = [];
        const missingFields = [];

        for (const key of fieldKeys) {
            const currentValue = cleanText(leadObj[key]);
            const fieldValid = Boolean(fieldsObj[key]);
            if (fieldValid) {
                passedFields.push(key);
            } else if (!currentValue) {
                missingFields.push(key);
            } else {
                failedFields.push(key);
            }
        }

        const hasContactAnchor = Boolean(fieldsObj.email || fieldsObj.phone);
        const reasons = [];

        if (!hasContactAnchor) {
            reasons.push('Missing verified phone or email contact anchor');
        }
        if (failedFields.length > 0) {
            reasons.push(`Check format for: ${failedFields.join(', ')}`);
        }
        if (missingFields.length > 0 && !isValid) {
            reasons.push(`Missing fields: ${missingFields.join(', ')}`);
        }
        if (confidence < minThreshold) {
            reasons.push(`Confidence (${confidence}%) is below minimum threshold (${minThreshold}%)`);
        } else if (confidence < highThreshold) {
            reasons.push(`Confidence (${confidence}%) is below high-confidence target (${highThreshold}%)`);
        }

        let reviewTier = REVIEW_TIERS.AUTO_READY;
        let requiresManualReview = false;

        if (!hasContactAnchor || confidence < minThreshold || failedFields.includes('email') || failedFields.includes('phone')) {
            reviewTier = REVIEW_TIERS.MANUAL_REQUIRED;
            requiresManualReview = true;
        } else if (!isValid || confidence < highThreshold || failedFields.length > 0) {
            reviewTier = REVIEW_TIERS.REVIEW_RECOMMENDED;
            requiresManualReview = true;
        }

        const summaryText = formatValidationSummary(
            { isValid, confidence, fields: fieldsObj },
            leadObj,
            {
                passedFields,
                failedFields,
                missingFields,
                reviewTier,
                requiresManualReview
            }
        );

        return {
            reviewTier,
            requiresManualReview,
            confidence,
            highConfidenceThreshold: highThreshold,
            minConfidenceThreshold: minThreshold,
            passedFields,
            failedFields,
            missingFields,
            reasons,
            summaryText
        };
    }

    function formatValidationSummary(validation, lead, derived) {
        const val = validation && typeof validation === 'object' ? validation : {};
        const fieldsObj = val.fields && typeof val.fields === 'object' ? val.fields : {};
        const info = derived && typeof derived === 'object' ? derived : {};

        const passed = Array.isArray(info.passedFields)
            ? info.passedFields
            : ['name', 'email', 'phone', 'company'].filter((k) => Boolean(fieldsObj[k]));
        const flagged = Array.isArray(info.failedFields) ? info.failedFields : [];
        const tier = info.reviewTier || (val.isValid ? REVIEW_TIERS.AUTO_READY : REVIEW_TIERS.MANUAL_REQUIRED);

        const passedLabel = passed.length > 0 ? passed.join(', ') : 'none';
        if (flagged.length > 0) {
            return `${tier}: verified [${passedLabel}]; review [${flagged.join(', ')}]`;
        }
        return `${tier}: verified [${passedLabel}]`;
    }

    const api = {
        DEFAULT_REVIEW_THRESHOLDS,
        REVIEW_TIERS,
        evaluateReviewWorkflow,
        formatValidationSummary
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
    globalScope.ClientHubReviewWorkflow = api;
})(typeof window !== 'undefined' ? window : globalThis);