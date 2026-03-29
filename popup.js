// popup.js

let allHighlights = [];
let pendingDeleteId = null;
let apiKey = '';

// DOM refs
const listEl = document.getElementById('highlights-list');
const emptyEl = document.getElementById('empty-state');
const countBadge = document.getElementById('count-badge');
const searchInput = document.getElementById('search-input');
const clearAllBtn = document.getElementById('clear-all-btn');
const apiKeyInput = document.getElementById('api-key-input');
const apiSaveBtn = document.getElementById('api-save-btn');
const apiHint = document.getElementById('api-hint');
const modalOverlay = document.getElementById('modal-overlay');
const modalCancel = document.getElementById('modal-cancel');
const modalConfirm = document.getElementById('modal-confirm');

// Init
document.addEventListener('DOMContentLoaded', () => {
  loadApiKey();
  loadHighlights();

  searchInput.addEventListener('input', renderHighlights);
  clearAllBtn.addEventListener('click', handleClearAll);
  apiSaveBtn.addEventListener('click', saveApiKey);
  modalCancel.addEventListener('click', closeModal);
  modalConfirm.addEventListener('click', confirmDelete);
  apiKeyInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') saveApiKey(); });
});

function loadApiKey() {
  chrome.storage.local.get({ openaiKey: '' }, (result) => {
    apiKey = result.openaiKey || '';
    if (apiKey) {
      apiKeyInput.value = apiKey;
      apiHint.textContent = '✓ Key saved — AI summaries enabled';
      apiHint.className = 'api-hint success';
    }
  });
}

function saveApiKey() {
  const val = apiKeyInput.value.trim();
  if (!val) {
    apiHint.textContent = 'Please enter a valid API key.';
    apiHint.className = 'api-hint error';
    return;
  }
  chrome.storage.local.set({ openaiKey: val }, () => {
    apiKey = val;
    apiHint.textContent = '✓ Key saved — AI summaries enabled';
    apiHint.className = 'api-hint success';
  });
}

function loadHighlights() {
  chrome.storage.local.get({ highlights: [] }, (result) => {
    allHighlights = result.highlights || [];
    renderHighlights();
  });
}

function renderHighlights() {
  const query = searchInput.value.toLowerCase().trim();
  const filtered = query
    ? allHighlights.filter(h =>
        h.text.toLowerCase().includes(query) ||
        (h.title || '').toLowerCase().includes(query)
      )
    : allHighlights;

  countBadge.textContent = allHighlights.length;

  // Clear existing cards (keep empty state)
  const cards = listEl.querySelectorAll('.highlight-card');
  cards.forEach(c => c.remove());

  if (filtered.length === 0) {
    emptyEl.style.display = 'block';
    if (query) {
      emptyEl.querySelector('p').textContent = 'No results found.';
      emptyEl.querySelector('.empty-hint').textContent = 'Try a different search term.';
    } else {
      emptyEl.querySelector('p').textContent = 'No highlights yet.';
      emptyEl.querySelector('.empty-hint').textContent = 'Select text on any page and click "Save Highlight?"';
    }
    return;
  }

  emptyEl.style.display = 'none';

  filtered.forEach(h => {
    const card = createCard(h);
    listEl.appendChild(card);
  });
}

function createCard(highlight) {
  const card = document.createElement('div');
  card.className = 'highlight-card';
  card.dataset.id = highlight.id;

  const date = new Date(highlight.timestamp);
  const timeStr = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    + ' · ' + date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

  const hostname = tryGetHostname(highlight.url);
  const isLong = highlight.text.length > 200;

  card.innerHTML = `
    <div class="card-meta">
      <a class="card-source" href="${escHtml(highlight.url)}" title="${escHtml(highlight.title || highlight.url)}" target="_blank">${escHtml(hostname)}</a>
      <span class="card-time">${timeStr}</span>
    </div>
    <div class="card-text" id="text-${highlight.id}">${escHtml(highlight.text)}</div>
    ${highlight.summary ? `<div class="summary-box">${escHtml(highlight.summary)}</div>` : ''}
    <div class="card-actions">
      <button class="card-btn summarize-btn" data-id="${highlight.id}" ${!apiKey ? 'title="Add OpenAI key above to use AI summaries"' : ''}>
        ✦ Summarize
      </button>
      <button class="card-btn delete-btn" data-id="${highlight.id}">✕ Delete</button>
      ${isLong ? `<button class="card-btn expand-btn" data-id="${highlight.id}">↕ Expand</button>` : ''}
    </div>
  `;

  // Summarize button
  card.querySelector('.summarize-btn').addEventListener('click', () => summarize(highlight.id, card));

  // Delete button
  card.querySelector('.delete-btn').addEventListener('click', () => {
    pendingDeleteId = highlight.id;
    modalOverlay.style.display = 'flex';
  });

  // Expand button
  const expandBtn = card.querySelector('.expand-btn');
  if (expandBtn) {
    expandBtn.addEventListener('click', () => {
      const textEl = card.querySelector('.card-text');
      const expanded = textEl.classList.toggle('expanded');
      expandBtn.textContent = expanded ? '↑ Collapse' : '↕ Expand';
    });
  }

  return card;
}

async function summarize(id, card) {
  if (!apiKey) {
    apiHint.textContent = '⚠ Please enter and save your OpenAI API key first.';
    apiHint.className = 'api-hint error';
    apiKeyInput.focus();
    return;
  }

  const highlight = allHighlights.find(h => h.id === id);
  if (!highlight) return;

  // Show loading in card
  let summaryBox = card.querySelector('.summary-box');
  if (!summaryBox) {
    summaryBox = document.createElement('div');
    summaryBox.className = 'summary-box';
    const actionsEl = card.querySelector('.card-actions');
    card.insertBefore(summaryBox, actionsEl);
  }

  summaryBox.innerHTML = `<div class="summary-loading"><div class="spinner"></div> Summarizing…</div>`;

  try {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: 'gpt-3.5-turbo',
        messages: [
          {
            role: 'system',
            content: 'You are a concise summarizer. Summarize the given text in 1-2 sentences, capturing the core idea.'
          },
          {
            role: 'user',
            content: highlight.text
          }
        ],
        max_tokens: 120,
        temperature: 0.5
      })
    });

    const data = await response.json();

    if (data.error) {
      summaryBox.textContent = `Error: ${data.error.message}`;
      return;
    }

    const summary = data.choices[0]?.message?.content?.trim() || 'Could not generate summary.';
    summaryBox.textContent = summary;

    // Save summary to storage
    highlight.summary = summary;
    chrome.storage.local.set({ highlights: allHighlights });

  } catch (err) {
    summaryBox.textContent = 'Network error. Check your API key and internet connection.';
  }
}

function handleClearAll() {
  if (allHighlights.length === 0) return;
  if (!confirm('Clear all highlights? This cannot be undone.')) return;
  chrome.storage.local.set({ highlights: [] }, () => {
    allHighlights = [];
    renderHighlights();
  });
}

function closeModal() {
  modalOverlay.style.display = 'none';
  pendingDeleteId = null;
}

function confirmDelete() {
  if (!pendingDeleteId) return;
  allHighlights = allHighlights.filter(h => h.id !== pendingDeleteId);
  chrome.storage.local.set({ highlights: allHighlights }, () => {
    closeModal();
    renderHighlights();
  });
}

function tryGetHostname(url) {
  try { return new URL(url).hostname.replace('www.', ''); }
  catch { return url; }
}

function escHtml(str) {
  return (str || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
