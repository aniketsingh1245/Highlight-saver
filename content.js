// content.js - Injected into every webpage

let savePopup = null;
let selectedText = '';
let selectedRange = null;

// Listen for mouseup to detect text selection
document.addEventListener('mouseup', (e) => {
  // Small delay to let selection finalize
  setTimeout(() => {
    const selection = window.getSelection();
    const text = selection.toString().trim();

    if (text.length > 0) {
      selectedText = text;
      selectedRange = selection.getRangeAt(0);
      showSavePopup(e.clientX, e.clientY);
    } else {
      hideSavePopup();
    }
  }, 10);
});

// Hide popup when clicking elsewhere
document.addEventListener('mousedown', (e) => {
  if (savePopup && !savePopup.contains(e.target)) {
    hideSavePopup();
  }
});

function showSavePopup(x, y) {
  hideSavePopup();

  savePopup = document.createElement('div');
  savePopup.id = 'hs-save-popup';
  savePopup.innerHTML = `
    <span class="hs-icon">✦</span>
    <span class="hs-label">Save Highlight?</span>
    <button class="hs-btn hs-save-btn" id="hs-save-btn">Save</button>
    <button class="hs-btn hs-cancel-btn" id="hs-cancel-btn">✕</button>
  `;

  document.body.appendChild(savePopup);

  // Position popup near cursor but keep within viewport
  const popupWidth = 220;
  const popupHeight = 44;
  let left = x + window.scrollX + 10;
  let top = y + window.scrollY - popupHeight - 10;

  if (left + popupWidth > window.scrollX + window.innerWidth - 10) {
    left = window.scrollX + window.innerWidth - popupWidth - 10;
  }
  if (top < window.scrollY + 10) {
    top = y + window.scrollY + 20;
  }

  savePopup.style.left = left + 'px';
  savePopup.style.top = top + 'px';

  // Trigger animation
  requestAnimationFrame(() => {
    savePopup.classList.add('hs-visible');
  });

  document.getElementById('hs-save-btn').addEventListener('click', saveHighlight);
  document.getElementById('hs-cancel-btn').addEventListener('click', hideSavePopup);
}

function hideSavePopup() {
  if (savePopup) {
    savePopup.remove();
    savePopup = null;
  }
}

function saveHighlight() {
  if (!selectedText) return;

  const highlight = {
    id: Date.now().toString(),
    text: selectedText,
    url: window.location.href,
    title: document.title,
    timestamp: new Date().toISOString(),
    summary: null
  };

  chrome.storage.local.get({ highlights: [] }, (result) => {
    const highlights = result.highlights;
    highlights.unshift(highlight); // newest first
    chrome.storage.local.set({ highlights }, () => {
      showSavedFeedback();
    });
  });

  hideSavePopup();
}

function showSavedFeedback() {
  const toast = document.createElement('div');
  toast.id = 'hs-toast';
  toast.textContent = '✦ Highlight saved!';
  document.body.appendChild(toast);

  requestAnimationFrame(() => toast.classList.add('hs-toast-visible'));

  setTimeout(() => {
    toast.classList.remove('hs-toast-visible');
    setTimeout(() => toast.remove(), 400);
  }, 2000);
}
