// Share a result card: the native share sheet (with the image where the browser allows files), else copy the
// image to the clipboard, else download it. Browsers only allow share/clipboard right after a click, so the
// caller renders the card ahead of time and passes the PNG as a promise that is usually already resolved.

/** canvas -> PNG blob */
export function canvasToPng(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('toBlob failed'))), 'image/png'));
}

/**
 * @param {{png: Promise<Blob>, text: string, url?: string|null, fileName?: string}} share
 * @returns {Promise<'native-file'|'native-text'|'clipboard'|'download'|'cancel'|'failed'>}
 */
export async function shareCard({ png, text, url = null, fileName = 'slop-drift-result.png' }) {
  const nav = globalThis.navigator;
  const message = url ? `${text} ${url}` : text;
  try {
    // Native sheet with the image (phones, Safari, Edge). canShare must be asked with a real File.
    // Ask with an empty placeholder first: awaiting the PNG for a browser that can't share files would spend
    // the click's user activation before the clipboard branch below needs it (Safari).
    if (nav?.share && nav.canShare && typeof File === 'function' && nav.canShare({ files: [new File([], fileName, { type: 'image/png' })] })) {
      const file = new File([await png], fileName, { type: 'image/png' });
      {
        await nav.share({ files: [file], text: message });
        return 'native-file';
      }
    }
    // Desktop Chrome/Firefox: copy image and text together. ClipboardItem takes the promise directly,
    // which keeps Safari's click requirement satisfied even if the PNG is still encoding.
    if (nav?.clipboard?.write && typeof ClipboardItem === 'function') {
      await nav.clipboard.write([new ClipboardItem({
        'image/png': png,
        'text/plain': new Blob([message], { type: 'text/plain' }),
      })]);
      return 'clipboard';
    }
    if (nav?.share) {
      await nav.share({ text, ...(url ? { url } : {}) });
      return 'native-text';
    }
  } catch (error) {
    if (error?.name === 'AbortError') return 'cancel';
    // Fall through to the download: clipboard permission denied, share refused, etc.
  }
  try {
    const href = URL.createObjectURL(await png);
    const a = Object.assign(document.createElement('a'), { href, download: fileName });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 10_000);
    return 'download';
  } catch {
    return 'failed';
  }
}
