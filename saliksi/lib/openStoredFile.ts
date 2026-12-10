/**
 * Opens a file the student saved in the browser (an `idb://` address) or a normal link
 * in a new tab. Stored files are opened as a blob, never written into a page as HTML.
 */
export async function openStoredFile(target: string): Promise<boolean> {
  if (!target.startsWith("idb://")) {
    window.open(target, "_blank", "noopener,noreferrer");
    return true;
  }
  // Open the tab first, while the click still counts as a user action, so it isn't blocked.
  const tab = window.open("", "_blank");
  try {
    const { getFile } = await import("@/lib/idb");
    const dataUrl = await getFile(target.slice("idb://".length));
    if (!dataUrl) throw new Error("File not found");
    const blob = await (await fetch(dataUrl)).blob();
    const blobUrl = URL.createObjectURL(blob);
    if (tab) tab.location.href = blobUrl;
    else window.open(blobUrl, "_blank");
    setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    return true;
  } catch (err) {
    console.error(err);
    tab?.close();
    return false;
  }
}
