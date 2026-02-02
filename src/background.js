const VIEWER_PATH = "src/viewer.html";

const isPdfUrl = (url = "") => {
  try {
    const parsed = new URL(url);
    return parsed.pathname.toLowerCase().endsWith(".pdf");
  } catch {
    return url.toLowerCase().includes(".pdf");
  }
};

const openViewer = (url) => {
  const target = `${VIEWER_PATH}?file=${encodeURIComponent(url)}`;
  chrome.tabs.create({ url: chrome.runtime.getURL(target) });
};

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "zensheet-open-link",
    title: "Open PDF in Zensheet",
    contexts: ["link"]
  });

  chrome.contextMenus.create({
    id: "zensheet-open-page",
    title: "Open current tab in Zensheet",
    contexts: ["page"]
  });
});

chrome.action.onClicked.addListener(async (tab) => {
  if (tab?.url && isPdfUrl(tab.url)) {
    openViewer(tab.url);
    return;
  }

  chrome.tabs.create({ url: chrome.runtime.getURL(VIEWER_PATH) });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === "zensheet-open-link" && info.linkUrl) {
    openViewer(info.linkUrl);
    return;
  }

  if (info.menuItemId === "zensheet-open-page" && tab?.url) {
    openViewer(tab.url);
  }
});
