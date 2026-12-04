/**
 * Extracts image files from a ClipboardEvent (files list or DataTransfer items)
 * and assigns unique filenames to anonymous screenshot pastes.
 */
export function extractClipboardImages(e: ClipboardEvent): File[] {
  const rawFiles: File[] = [];

  if (e.clipboardData?.files && e.clipboardData.files.length > 0) {
    for (let i = 0; i < e.clipboardData.files.length; i++) {
      const f = e.clipboardData.files[i];
      if (f.type.startsWith('image/') || f.name.toLowerCase().endsWith('.svg')) {
        rawFiles.push(f);
      }
    }
  }

  if (rawFiles.length === 0 && e.clipboardData?.items) {
    for (let i = 0; i < e.clipboardData.items.length; i++) {
      const f = e.clipboardData.items[i].getAsFile();
      if (f && (f.type.startsWith('image/') || e.clipboardData.items[i].type.startsWith('image/'))) {
        rawFiles.push(f);
      }
    }
  }

  return rawFiles.map((f, idx) => {
    const ext = f.type ? f.type.split('/')[1]?.replace('+xml', '') : 'png';
    const isGenericName = !f.name || f.name === 'image.png' || f.name === 'blob';
    const safeName = isGenericName ? `screenshot_${Date.now()}_${idx + 1}.${ext || 'png'}` : f.name;
    return new File([f], safeName, { type: f.type || 'image/png' });
  });
}
