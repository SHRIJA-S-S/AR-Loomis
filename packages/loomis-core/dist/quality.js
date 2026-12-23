"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.QUALITY_MESSAGES = exports.QUALITY_THRESHOLDS = void 0;
exports.analyzeImageLighting = analyzeImageLighting;
exports.validateFaceQuality = validateFaceQuality;
exports.QUALITY_THRESHOLDS = {
    MIN_BRIGHTNESS: 0.18, // Normalized 0..1 (approx 45/255)
    MIN_CONTRAST: 0.08, // Normalized standard deviation
};
exports.QUALITY_MESSAGES = {
    NO_FACE: 'No face detected. Please ensure the portrait is clearly visible and facing the camera.',
    MULTI_FACE: 'Multiple faces detected. Please frame a single subject portrait.',
    DARK_PHOTO: 'Photo is too dark. Please take or pick a brighter photo with clear lighting.',
    LOW_CONTRAST: 'Photo contrast is too low. Try taking a photo with stronger lighting definition.',
};
/**
 * Evaluates image brightness and contrast from raw pixel buffer (RGBA or Grayscale).
 */
function analyzeImageLighting(image) {
    const data = image.data;
    const numPixels = image.width * image.height;
    if (numPixels === 0 || data.length === 0) {
        return { brightness: 0, contrast: 0 };
    }
    const isRGBA = data.length >= numPixels * 4;
    const step = isRGBA ? 4 : 1;
    const sampleStride = Math.max(1, Math.floor(numPixels / 10000)); // Sample ~10,000 pixels for speed (<10ms)
    let sum = 0;
    let count = 0;
    for (let i = 0; i < data.length; i += step * sampleStride) {
        let lum;
        if (isRGBA) {
            // Rec. 709 luminance weights
            lum = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
        }
        else {
            lum = data[i];
        }
        sum += lum;
        count++;
    }
    const meanLum = count > 0 ? sum / count : 0;
    const normalizedBrightness = meanLum / 255;
    // Calculate standard deviation for contrast
    let varianceSum = 0;
    for (let i = 0; i < data.length; i += step * sampleStride) {
        let lum;
        if (isRGBA) {
            lum = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
        }
        else {
            lum = data[i];
        }
        const diff = lum / 255 - normalizedBrightness;
        varianceSum += diff * diff;
    }
    const normalizedContrast = count > 0 ? Math.sqrt(varianceSum / count) : 0;
    return {
        brightness: normalizedBrightness,
        contrast: normalizedContrast,
    };
}
/**
 * Validates face detection count and image quality conditions,
 * producing artist-friendly error messages.
 */
function validateFaceQuality(faceCount, brightness, contrast) {
    if (brightness < exports.QUALITY_THRESHOLDS.MIN_BRIGHTNESS) {
        return {
            isValid: false,
            brightness,
            contrast,
            faceCount,
            errorCode: 'DARK_PHOTO',
            userMessage: exports.QUALITY_MESSAGES.DARK_PHOTO,
        };
    }
    if (faceCount === 0) {
        return {
            isValid: false,
            brightness,
            contrast,
            faceCount,
            errorCode: 'NO_FACE',
            userMessage: exports.QUALITY_MESSAGES.NO_FACE,
        };
    }
    if (faceCount > 1) {
        return {
            isValid: false,
            brightness,
            contrast,
            faceCount,
            errorCode: 'MULTI_FACE',
            userMessage: exports.QUALITY_MESSAGES.MULTI_FACE,
        };
    }
    if (contrast < exports.QUALITY_THRESHOLDS.MIN_CONTRAST) {
        return {
            isValid: false,
            brightness,
            contrast,
            faceCount,
            errorCode: 'LOW_CONTRAST',
            userMessage: exports.QUALITY_MESSAGES.LOW_CONTRAST,
        };
    }
    return {
        isValid: true,
        brightness,
        contrast,
        faceCount,
    };
}
