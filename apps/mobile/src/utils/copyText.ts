import { Platform, Share } from 'react-native';
import * as Clipboard from 'expo-clipboard';

/**
 * Copies plain text diagnostics to the device clipboard across native Android/iOS and web.
 */
export async function copyPlainText(text: string): Promise<'clipboard' | 'share' | 'failed'> {
  try {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return 'clipboard';
    }
    await Clipboard.setStringAsync(text);
    return 'clipboard';
  } catch {
    try {
      if (Platform.OS !== 'web') {
        await Share.share({ message: text });
        return 'share';
      }
    } catch {
      // Ignore share cancellation
    }
    return 'failed';
  }
}
