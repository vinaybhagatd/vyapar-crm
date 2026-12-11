/**
 * ClientHub
 * Phase 10.5 - Deterministic Image Conditioning for Photographed Cards
 *
 * Pure pixel helpers used by ocr.worker.js before text detection:
 *   - estimateSkewAngle      projection-profile skew estimate on a downscaled copy
 *   - rotateImageData        bilinear rotation with white letterboxing
 *   - normalizeIllumination  percentile contrast stretch for under-exposed photos
 *   - preprocessImageData    orchestrates the steps above
 *
 * No DOM, no canvas, no network and no model access: the same code runs inside
 * the classic Web Worker and inside the Playwright unit tests.
 */

(function attachImagePreprocess(scope) {
    'use strict';

    // Skew estimation runs on a small grayscale copy so the angle search costs
    // the same regardless of the camera resolution.
    const SAMPLE_MAX_SIDE = 320;
    const MIN_INK_PIXELS = 120;
    const MIN_SKEW_DEGREES = 1;
    const MAX_SKEW_DEGREES = 15;
    const COARSE_STEP_DEGREES = 2;
    const FINE_STEP_DEGREES = 0.5;
    const MIN_SCORE_GAIN = 1.06;
    const MIN_ROTATION_SIDE = 64;

    function buildGrayscale(imageData, maxSide) {
        const { data, width, height } = imageData;
        const scale = Math.min(1, maxSide / Math.max(width, height));
        const sampleWidth = Math.max(16, Math.round(width * scale));
        const sampleHeight = Math.max(16, Math.round(height * scale));
        const gray = new Float32Array(sampleWidth * sampleHeight);

        for (let y = 0; y < sampleHeight; y += 1) {
            const srcY = Math.min(height - 1, Math.floor(((y + 0.5) * height) / sampleHeight));
            for (let x = 0; x < sampleWidth; x += 1) {
                const srcX = Math.min(width - 1, Math.floor(((x + 0.5) * width) / sampleWidth));
                const idx = (srcY * width + srcX) * 4;
                gray[y * sampleWidth + x] =
                    (data[idx] * 0.299) + (data[idx + 1] * 0.587) + (data[idx + 2] * 0.114);
            }
        }

        return { gray, width: sampleWidth, height: sampleHeight };
    }

    function collectInkPoints(gray, width, height) {
        if (width < 3 || height < 3) return [];

        // Gradient edges are used rather than Otsu-dark pixels: a photographed
        // card often carries a large shadow gradient that Otsu would classify
        // as ink and that would drag the skew estimate away from the text rows.
        const magnitudes = new Float32Array(width * height);
        let maxMagnitude = 0;

        for (let y = 1; y < height - 1; y += 1) {
            const row = y * width;
            for (let x = 1; x < width - 1; x += 1) {
                const idx = row + x;
                const topLeft = gray[idx - width - 1];
                const topCenter = gray[idx - width];
                const topRight = gray[idx - width + 1];
                const middleLeft = gray[idx - 1];
                const middleRight = gray[idx + 1];
                const bottomLeft = gray[idx + width - 1];
                const bottomCenter = gray[idx + width];
                const bottomRight = gray[idx + width + 1];

                const gradientX = (topRight + (2 * middleRight) + bottomRight) -
                    (topLeft + (2 * middleLeft) + bottomLeft);
                const gradientY = (bottomLeft + (2 * bottomCenter) + bottomRight) -
                    (topLeft + (2 * topCenter) + topRight);
                const magnitude = Math.hypot(gradientX, gradientY);
                magnitudes[idx] = magnitude;
                if (magnitude > maxMagnitude) maxMagnitude = magnitude;
            }
        }

        if (maxMagnitude < 16) return [];

        const histogram = new Uint32Array(256);
        let sampled = 0;
        for (let i = 0; i < magnitudes.length; i += 1) {
            const magnitude = magnitudes[i];
            if (magnitude < 40) continue;
            const bin = Math.min(255, Math.round((magnitude / maxMagnitude) * 255));
            histogram[bin] += 1;
            sampled += 1;
        }
        if (sampled < MIN_INK_PIXELS) return [];

        // Keep the strongest edge band. Weak shadows and paper texture sit in
        // the low bins; glyph outlines dominate the upper bins.
        const target = sampled * 0.72;
        let seen = 0;
        let thresholdBin = 0;
        for (let i = 0; i < histogram.length; i += 1) {
            seen += histogram[i];
            if (seen >= target) {
                thresholdBin = i;
                break;
            }
        }
        const threshold = Math.max(40, (thresholdBin / 255) * maxMagnitude);

        const points = [];
        for (let y = 0; y < height; y += 1) {
            for (let x = 0; x < width; x += 1) {
                if (magnitudes[y * width + x] >= threshold) {
                    points.push(x, y);
                }
            }
        }
        return points;
    }

    function projectionScore(points, sin, cos, binHeight, offset, binCount) {
        const bins = new Float64Array(binCount);
        for (let i = 0; i < points.length; i += 2) {
            const x = points[i];
            const y = points[i + 1];
            // Rotate the point by -angle. Glyph rows collapse onto a small
            // number of projection bins when the angle matches the baseline.
            const projected = (-x * sin) + (y * cos);
            let bin = Math.floor((projected + offset) / binHeight);
            if (bin < 0) bin = 0;
            else if (bin >= binCount) bin = binCount - 1;
            bins[bin] += 1;
        }

        let score = 0;
        for (let i = 0; i < bins.length; i += 1) {
            score += bins[i] * bins[i];
        }
        return score;
    }

    function estimateSkewAngle(imageData) {
        if (!imageData || !imageData.data || !imageData.width || !imageData.height) {
            return 0;
        }
        if (Math.min(imageData.width, imageData.height) < MIN_ROTATION_SIDE) {
            return 0;
        }

        const sample = buildGrayscale(imageData, SAMPLE_MAX_SIDE);
        const points = collectInkPoints(sample.gray, sample.width, sample.height);
        if (points.length / 2 < MIN_INK_PIXELS) {
            return 0;
        }

        const diagonal = Math.hypot(sample.width, sample.height);
        const binHeight = 2;
        const binCount = Math.ceil(diagonal / binHeight) + 4;
        const offset = (diagonal / 2) + 2;

        const scoreAt = (degrees) => {
            const radians = (degrees * Math.PI) / 180;
            return projectionScore(points, Math.sin(radians), Math.cos(radians), binHeight, offset, binCount);
        };

        const zeroScore = scoreAt(0);
        if (!(zeroScore > 0)) return 0;

        let bestAngle = 0;
        let bestScore = zeroScore;

        for (let angle = -MAX_SKEW_DEGREES; angle <= MAX_SKEW_DEGREES; angle += COARSE_STEP_DEGREES) {
            if (angle === 0) continue;
            const score = scoreAt(angle);
            if (score > bestScore) {
                bestScore = score;
                bestAngle = angle;
            }
        }

        const coarseAngle = bestAngle;
        for (
            let angle = coarseAngle - COARSE_STEP_DEGREES;
            angle <= coarseAngle + COARSE_STEP_DEGREES;
            angle += FINE_STEP_DEGREES
        ) {
            if (angle < -MAX_SKEW_DEGREES || angle > MAX_SKEW_DEGREES) continue;
            const score = scoreAt(angle);
            if (score > bestScore) {
                bestScore = score;
                bestAngle = angle;
            }
        }

        if (Math.abs(bestAngle) < MIN_SKEW_DEGREES) return 0;
        if (Math.abs(bestAngle) >= MAX_SKEW_DEGREES) return 0;
        if (bestScore < zeroScore * MIN_SCORE_GAIN) return 0;

        return Math.round(bestAngle * 4) / 4;
    }

    function rotateImageData(imageData, angleDegrees) {
        if (!imageData || !imageData.data || angleDegrees === 0 || !Number.isFinite(angleDegrees)) {
            return imageData;
        }

        const { data, width, height } = imageData;
        const output = new Uint8ClampedArray(width * height * 4);
        output.fill(255);

        const radians = (angleDegrees * Math.PI) / 180;
        const sin = Math.sin(radians);
        const cos = Math.cos(radians);
        const centerX = (width - 1) / 2;
        const centerY = (height - 1) / 2;
        const maxX = width - 1;
        const maxY = height - 1;

        for (let y = 0; y < height; y += 1) {
            const dy = y - centerY;
            for (let x = 0; x < width; x += 1) {
                const dx = x - centerX;
                // Inverse mapping: destination pixel -> source pixel.
                const sourceX = (cos * dx) + (sin * dy) + centerX;
                const sourceY = (-sin * dx) + (cos * dy) + centerY;

                if (sourceX < 0 || sourceY < 0 || sourceX > maxX || sourceY > maxY) {
                    continue; // white letterbox
                }

                const x0 = Math.floor(sourceX);
                const y0 = Math.floor(sourceY);
                const x1 = Math.min(x0 + 1, maxX);
                const y1 = Math.min(y0 + 1, maxY);
                const fx = sourceX - x0;
                const fy = sourceY - y0;

                const topLeft = (y0 * width + x0) * 4;
                const topRight = (y0 * width + x1) * 4;
                const bottomLeft = (y1 * width + x0) * 4;
                const bottomRight = (y1 * width + x1) * 4;
                const target = (y * width + x) * 4;

                for (let channel = 0; channel < 3; channel += 1) {
                    const top = (data[topLeft + channel] * (1 - fx)) + (data[topRight + channel] * fx);
                    const bottom = (data[bottomLeft + channel] * (1 - fx)) + (data[bottomRight + channel] * fx);
                    output[target + channel] = (top * (1 - fy)) + (bottom * fy);
                }
            }
        }

        return { data: output, width, height };
    }

    function findPercentile(histogram, total, fraction) {
        const target = total * fraction;
        let seen = 0;
        for (let i = 0; i < histogram.length; i += 1) {
            seen += histogram[i];
            if (seen >= target) return i;
        }
        return histogram.length - 1;
    }

    function normalizeIllumination(imageData) {
        const unchanged = { imageData, changed: false };
        if (!imageData || !imageData.data || !imageData.width || !imageData.height) {
            return unchanged;
        }

        const { data } = imageData;
        const histogram = new Uint32Array(256);
        let total = 0;
        for (let i = 0; i < data.length; i += 4) {
            const luminance = Math.round((data[i] * 0.299) + (data[i + 1] * 0.587) + (data[i + 2] * 0.114));
            histogram[Math.max(0, Math.min(255, luminance))] += 1;
            total += 1;
        }
        if (total === 0) return unchanged;

        const low = findPercentile(histogram, total, 0.01);
        const high = findPercentile(histogram, total, 0.99);
        if (high - low < 24) return unchanged;
        if (low <= 2 && high >= 253) return unchanged;

        const gain = 255 / (high - low);
        const offset = -low * gain;
        if (Math.abs(gain - 1) < 0.02 && Math.abs(offset) < 2) return unchanged;

        const output = new Uint8ClampedArray(data.length);
        for (let i = 0; i < data.length; i += 4) {
            output[i] = (data[i] * gain) + offset;
            output[i + 1] = (data[i + 1] * gain) + offset;
            output[i + 2] = (data[i + 2] * gain) + offset;
            output[i + 3] = data[i + 3];
        }

        return { imageData: { data: output, width: imageData.width, height: imageData.height }, changed: true };
    }

    /**
     * Condition a photographed card before detection. Returns the conditioned
     * image plus diagnostics that the worker reports with the COMPLETE payload.
     */
    function preprocessImageData(imageData) {
        const unchanged = {
            imageData,
            skewAngle: 0,
            rotationApplied: false,
            contrastNormalized: false
        };

        if (!imageData || !imageData.data || !imageData.width || !imageData.height) {
            return unchanged;
        }

        const contrast = normalizeIllumination(imageData);
        let current = contrast.imageData;

        const skewAngle = estimateSkewAngle(current);
        let rotationApplied = false;

        if (Math.abs(skewAngle) >= MIN_SKEW_DEGREES) {
            current = rotateImageData(current, -skewAngle);
            rotationApplied = true;
        }

        return {
            imageData: current,
            skewAngle,
            rotationApplied,
            contrastNormalized: contrast.changed
        };
    }

    const api = {
        estimateSkewAngle,
        rotateImageData,
        normalizeIllumination,
        preprocessImageData
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
    scope.ClientHubImagePreprocess = api;
})(typeof self !== 'undefined' ? self : globalThis);
