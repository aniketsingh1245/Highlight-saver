// background.js - Service worker

// Initialize storage on install
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get({ highlights: [] }, (result) => {
    if (!result.highlights) {
      chrome.storage.local.set({ highlights: [] });
    }
  });
  console.log('Highlight Saver extension installed.');
});
