// ==========================================================================
// Application State
// ==========================================================================
let state = {
    releases: [],          // Raw releases from API
    activeFilter: 'all',   // Currently active type filter
    searchQuery: '',       // Search input value
    selectedUpdates: new Map(), // Map of selected update IDs to update object details
    theme: 'dark'          // Current UI theme (dark or light)
};

// Character limit for standard X (Twitter) post
const TWEET_LIMIT = 280;

// Emojis mapping for different release note tags
const TYPE_EMOJIS = {
    'Feature': '🚀',
    'Change': '⚙️',
    'Breaking': '⚠️',
    'Announcement': '📢',
    'Issue': '🐛',
    'General': '📝'
};

// ==========================================================================
// Helper Functions
// ==========================================================================

// Helper to strip HTML tags to get raw text for tweets
function stripHtml(html) {
    let tmp = document.createElement("DIV");
    tmp.innerHTML = html;
    
    // Add spaces/newlines after blocks to preserve readability
    const blocks = tmp.querySelectorAll('p, li, h3');
    blocks.forEach(b => {
        b.innerHTML = b.innerHTML + ' ';
    });
    
    return tmp.textContent || tmp.innerText || "";
}

// Truncate text nicely to fit character limits
function truncateText(text, maxLength) {
    if (text.length <= maxLength) return text;
    // Find the last space before the limit to avoid cutting words
    const sub = text.substring(0, maxLength - 3);
    const lastSpace = sub.lastIndexOf(' ');
    if (lastSpace > maxLength * 0.7) {
        return sub.substring(0, lastSpace) + '...';
    }
    return sub + '...';
}

// Convert "June 25, 2026" or similar GCP title into a clean display date or ISO string
function formatDate(dateString) {
    return dateString; // The GCP titles are already formatted nicely like "June 25, 2026"
}

// Debounce helper to prevent performance lag on fast typing
function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

// ==========================================================================
// API Operations
// ==========================================================================
async function fetchReleases(forceRefresh = false) {
    toggleLoading(true);
    
    const refreshBtn = document.getElementById('refresh-btn');
    const refreshIcon = refreshBtn.querySelector('i');
    if (refreshIcon) refreshIcon.classList.add('spinning');
    
    try {
        const url = forceRefresh ? '/api/releases?refresh=true' : '/api/releases';
        const response = await fetch(url);
        
        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const data = await response.json();
        
        if (data.success) {
            state.releases = data.releases;
            showErrorState(false);
            
            // Set update counts & cache time
            updateStats(data);
            
            // Render the timeline
            renderTimeline();
        } else {
            throw new Error(data.error || "Failed to load feed data");
        }
    } catch (error) {
        console.error('Error fetching release notes:', error);
        showErrorState(true, error.message);
    } finally {
        toggleLoading(false);
        if (refreshIcon) refreshIcon.classList.remove('spinning');
    }
}

// ==========================================================================
// UI Rendering Operations
// ==========================================================================
function toggleLoading(isLoading) {
    const skeleton = document.getElementById('loading-skeleton');
    const timeline = document.getElementById('timeline');
    const emptyState = document.getElementById('empty-state');
    
    if (isLoading) {
        skeleton.style.display = 'flex';
        timeline.style.display = 'none';
        emptyState.style.display = 'none';
    } else {
        skeleton.style.display = 'none';
        timeline.style.display = 'flex';
    }
}

function showErrorState(show, message = "") {
    const errorState = document.getElementById('error-state');
    const timeline = document.getElementById('timeline');
    const skeleton = document.getElementById('loading-skeleton');
    
    if (show) {
        errorState.style.display = 'flex';
        document.getElementById('error-message').textContent = message;
        timeline.style.display = 'none';
        skeleton.style.display = 'none';
    } else {
        errorState.style.display = 'none';
    }
}

function updateStats(data) {
    const countElement = document.getElementById('update-count');
    const cacheTimeElement = document.getElementById('cache-time');
    
    // Count total sub-updates across all date entries
    let totalUpdates = 0;
    data.releases.forEach(r => {
        totalUpdates += r.updates.length;
    });
    
    countElement.textContent = `${totalUpdates} updates loaded from feed`;
    
    if (data.warning) {
        cacheTimeElement.textContent = data.warning;
        cacheTimeElement.style.color = 'var(--tag-issue)';
    } else {
        const now = new Date();
        cacheTimeElement.textContent = `Synced: ${now.toLocaleTimeString()}`;
        cacheTimeElement.style.color = 'var(--text-muted)';
    }
}

function getFilteredUpdates() {
    let filtered = [];
    
    state.releases.forEach(release => {
        const filteredUpdates = release.updates.filter(update => {
            // 1. Tag Filtering
            const matchesTag = state.activeFilter === 'all' || update.type.toLowerCase() === state.activeFilter.toLowerCase();
            
            // 2. Search Query Filtering
            let matchesSearch = true;
            if (state.searchQuery) {
                const query = state.searchQuery.toLowerCase();
                const plainText = stripHtml(update.content_html).toLowerCase();
                const typeText = update.type.toLowerCase();
                const dateText = release.title.toLowerCase();
                
                matchesSearch = plainText.includes(query) || 
                                typeText.includes(query) || 
                                dateText.includes(query);
            }
            
            return matchesTag && matchesSearch;
        });
        
        if (filteredUpdates.length > 0) {
            filtered.push({
                ...release,
                updates: filteredUpdates
            });
        }
    });
    
    return filtered;
}

function renderTimeline() {
    const timelineContainer = document.getElementById('timeline');
    const emptyState = document.getElementById('empty-state');
    const filteredData = getFilteredUpdates();
    
    timelineContainer.innerHTML = '';
    
    if (filteredData.length === 0) {
        timelineContainer.style.display = 'none';
        emptyState.style.display = 'flex';
        return;
    }
    
    emptyState.style.display = 'none';
    timelineContainer.style.display = 'flex';
    
    filteredData.forEach((release, releaseIdx) => {
        const node = document.createElement('div');
        node.className = 'timeline-node';
        
        // Date Header inside timeline node
        const dateHeader = document.createElement('div');
        dateHeader.className = 'timeline-date';
        
        const dateTitle = document.createElement('span');
        dateTitle.textContent = release.title;
        dateHeader.appendChild(dateTitle);
        
        if (release.link) {
            const dateLink = document.createElement('a');
            dateLink.className = 'timeline-date-link';
            dateLink.href = release.link;
            dateLink.target = '_blank';
            dateLink.title = 'View original release notes';
            dateLink.innerHTML = `<i data-lucide="external-link" style="width: 12px; height: 12px;"></i>`;
            dateHeader.appendChild(dateLink);
        }
        
        node.appendChild(dateHeader);
        
        // Individual update cards under this date
        release.updates.forEach((update, updateIdx) => {
            const updateId = `${releaseIdx}-${updateIdx}`;
            const card = document.createElement('div');
            card.className = 'update-card';
            if (state.selectedUpdates.has(updateId)) {
                card.classList.add('selected');
            }
            
            // Selector / Checkbox
            const selectorDiv = document.createElement('div');
            selectorDiv.className = 'card-selector';
            
            const checkLabel = document.createElement('label');
            checkLabel.className = 'checkbox-container';
            
            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.checked = state.selectedUpdates.has(updateId);
            checkbox.dataset.id = updateId;
            checkbox.dataset.releaseIdx = releaseIdx;
            checkbox.dataset.updateIdx = updateIdx;
            
            checkbox.addEventListener('change', (e) => {
                handleCardSelect(updateId, release, update, e.target.checked);
            });
            
            const checkmark = document.createElement('span');
            checkmark.className = 'checkmark';
            
            checkLabel.appendChild(checkbox);
            checkLabel.appendChild(checkmark);
            selectorDiv.appendChild(checkLabel);
            card.appendChild(selectorDiv);
            
            // Content area
            const contentArea = document.createElement('div');
            contentArea.className = 'card-content-area';
            
            // Header: Type Badge & Tweet Button
            const cardHeader = document.createElement('div');
            cardHeader.className = 'card-header';
            
            const badge = document.createElement('span');
            badge.className = `badge ${update.type.toLowerCase()}`;
            badge.textContent = update.type;
            cardHeader.appendChild(badge);
            
            const cardActions = document.createElement('div');
            cardActions.className = 'card-actions';
            
            const tweetBtn = document.createElement('button');
            tweetBtn.className = 'card-tweet-btn';
            tweetBtn.innerHTML = `<i data-lucide="twitter"></i> <span>Tweet</span>`;
            tweetBtn.addEventListener('click', () => {
                openTweetModalSingle(release, update);
            });
            cardActions.appendChild(tweetBtn);
            
            cardHeader.appendChild(cardActions);
            contentArea.appendChild(cardHeader);
            
            // Description
            const description = document.createElement('div');
            description.className = 'update-description';
            description.innerHTML = update.content_html;
            contentArea.appendChild(description);
            
            card.appendChild(contentArea);
            node.appendChild(card);
        });
        
        timelineContainer.appendChild(node);
    });
    
    // Instantiate all lucide icons rendered dynamically
    lucide.createIcons();
}

// ==========================================================================
// Selection & Thread Building Logic
// ==========================================================================
function handleCardSelect(updateId, release, update, isChecked) {
    const cards = document.querySelectorAll('.update-card');
    
    if (isChecked) {
        state.selectedUpdates.set(updateId, { release, update });
    } else {
        state.selectedUpdates.delete(updateId);
    }
    
    // Re-render timeline checks visually without full reload
    renderTimelineSelectionStates();
    
    // Update the multi-select action bar UI
    updateMultiSelectBar();
}

function renderTimelineSelectionStates() {
    const checkboxes = document.querySelectorAll('.card-selector input');
    checkboxes.forEach(box => {
        const updateId = box.dataset.id;
        const card = box.closest('.update-card');
        
        if (state.selectedUpdates.has(updateId)) {
            box.checked = true;
            card.classList.add('selected');
        } else {
            box.checked = false;
            card.classList.remove('selected');
        }
    });
}

function updateMultiSelectBar() {
    const bar = document.getElementById('multi-select-bar');
    const countSpan = document.getElementById('selected-count');
    const count = state.selectedUpdates.size;
    
    if (count > 0) {
        bar.style.display = 'flex';
        countSpan.textContent = `${count} update${count > 1 ? 's' : ''} selected`;
    } else {
        bar.style.display = 'none';
    }
}

function clearSelection() {
    state.selectedUpdates.clear();
    renderTimelineSelectionStates();
    updateMultiSelectBar();
}

// ==========================================================================
// Tweet Composition & Modal Control
// ==========================================================================
const dialog = document.getElementById('tweet-modal');
const textarea = document.getElementById('tweet-textarea');
const charCounter = document.getElementById('char-counter');
const progressCircle = document.querySelector('.progress-ring__circle');
const copyBtn = document.getElementById('copy-tweet-btn');
const postBtn = document.getElementById('post-tweet-btn');
const closeBtn = document.getElementById('close-modal-btn');
const threadWarning = document.getElementById('thread-warning');

// Setup circular progress indicators
const radius = 10;
const circumference = 2 * Math.PI * radius;
if (progressCircle) {
    progressCircle.style.strokeDasharray = `${circumference} ${circumference}`;
    progressCircle.style.strokeDashoffset = circumference;
}

function updateProgressRing(length) {
    if (!progressCircle) return;
    
    const percentage = Math.min(length / TWEET_LIMIT, 1);
    const offset = circumference - (percentage * circumference);
    progressCircle.style.strokeDashoffset = offset;
    
    // Color updates based on characters left
    const remaining = TWEET_LIMIT - length;
    charCounter.textContent = remaining;
    
    charCounter.classList.remove('warning', 'error');
    if (remaining <= 0) {
        charCounter.classList.add('error');
        progressCircle.setAttribute('stroke', 'var(--tag-breaking)');
        threadWarning.style.display = 'flex';
    } else if (remaining <= 30) {
        charCounter.classList.add('warning');
        progressCircle.setAttribute('stroke', 'var(--tag-issue)');
        threadWarning.style.display = 'none';
    } else {
        progressCircle.setAttribute('stroke', 'var(--primary)');
        threadWarning.style.display = 'none';
    }
}

textarea.addEventListener('input', (e) => {
    updateProgressRing(e.target.value.length);
});

// Setup click-outside-to-dismiss behavior for dialog
dialog.addEventListener('click', (event) => {
    const rect = dialog.getBoundingClientRect();
    const isInDialog = (rect.top <= event.clientY && event.clientY <= rect.top + rect.height &&
                        rect.left <= event.clientX && event.clientX <= rect.left + rect.width);
    if (!isInDialog) {
        dialog.close();
    }
});

closeBtn.addEventListener('click', () => dialog.close());

function openTweetModal(initialText) {
    textarea.value = initialText;
    updateProgressRing(initialText.length);
    dialog.showModal();
    
    // Focus textarea
    setTimeout(() => {
        textarea.focus();
        textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    }, 50);
}

// Compose single update tweet
function openTweetModalSingle(release, update) {
    const emoji = TYPE_EMOJIS[update.type] || '📝';
    const tag = update.type;
    const dateStr = formatDate(release.title);
    const rawDesc = stripHtml(update.content_html).trim();
    
    // Template:
    // 🚀 [Feature] BigQuery (June 25, 2026):
    // description...
    // 
    // Release notes: URL
    
    const prefix = `${emoji} [${tag}] BigQuery (${dateStr}):\n`;
    const suffix = `\n\nRelease notes: ${release.link}`;
    
    // Calculate how many characters we have left for the description
    const reservedLength = prefix.length + suffix.length;
    const maxDescLength = TWEET_LIMIT - reservedLength;
    
    const finalDesc = truncateText(rawDesc, maxDescLength);
    const tweetText = `${prefix}${finalDesc}${suffix}`;
    
    openTweetModal(tweetText);
}

// Compose thread or combined tweet for selected updates
function openTweetModalMultiple() {
    if (state.selectedUpdates.size === 0) return;
    
    const selected = Array.from(state.selectedUpdates.values());
    
    // Group updates by date/link for cleaner sharing
    // Since updates usually share a date, we can summarize
    let text = `📢 Latest BigQuery Release Updates:\n\n`;
    
    selected.forEach((item, index) => {
        const emoji = TYPE_EMOJIS[item.update.type] || '📝';
        const rawDesc = stripHtml(item.update.content_html).trim();
        // Brief single-line summary of each item
        const summary = truncateText(rawDesc, 60);
        text += `${emoji} [${item.update.type}] (${item.release.title}): ${summary}\n`;
    });
    
    // Append the link of the first selected item
    if (selected[0].release.link) {
        text += `\nRelease Notes: ${selected[0].release.link}`;
    }
    
    openTweetModal(text);
}

// Button actions inside Dialog
copyBtn.addEventListener('click', async () => {
    try {
        await navigator.clipboard.writeText(textarea.value);
        
        // Show temporary copy feedback
        const span = copyBtn.querySelector('span');
        const icon = copyBtn.querySelector('i');
        const originalText = span.textContent;
        
        span.textContent = 'Copied!';
        icon.setAttribute('data-lucide', 'check');
        lucide.createIcons();
        
        copyBtn.style.borderColor = 'var(--tag-feature)';
        copyBtn.style.color = 'var(--tag-feature)';
        
        setTimeout(() => {
            span.textContent = originalText;
            icon.setAttribute('data-lucide', 'copy');
            lucide.createIcons();
            copyBtn.style.borderColor = '';
            copyBtn.style.color = '';
        }, 1500);
    } catch (err) {
        console.error('Failed to copy text: ', err);
    }
});

postBtn.addEventListener('click', () => {
    const text = encodeURIComponent(textarea.value);
    const twitterUrl = `https://twitter.com/intent/tweet?text=${text}`;
    window.open(twitterUrl, '_blank', 'noopener,noreferrer');
    dialog.close();
});

// ==========================================================================
// Theme Toggling Logic
// ==========================================================================
function initTheme() {
    const savedTheme = localStorage.getItem('theme') || 'dark';
    setTheme(savedTheme);
}

function setTheme(theme) {
    state.theme = theme;
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
    
    const themeBtn = document.getElementById('theme-toggle');
    const icon = themeBtn.querySelector('i');
    
    if (theme === 'dark') {
        icon.setAttribute('data-lucide', 'sun');
    } else {
        icon.setAttribute('data-lucide', 'moon');
    }
    
    lucide.createIcons();
}

document.getElementById('theme-toggle').addEventListener('click', () => {
    const nextTheme = state.theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
});

// ==========================================================================
// Event Listeners & Bootstrapping
// ==========================================================================

// Refresh button event listener
document.getElementById('refresh-btn').addEventListener('click', () => {
    fetchReleases(true);
});

// Tag pill filtering event listeners
document.getElementById('tag-filters').addEventListener('click', (e) => {
    const pill = e.target.closest('.pill');
    if (!pill) return;
    
    // Remove active state from all pills
    document.querySelectorAll('.filter-pills .pill').forEach(btn => {
        btn.classList.remove('active');
    });
    
    // Set clicked pill active
    pill.classList.add('active');
    
    state.activeFilter = pill.dataset.filter;
    renderTimeline();
});

// Search input handling (with debounce)
const searchInput = document.getElementById('search-input');
const clearSearchBtn = document.getElementById('clear-search');

searchInput.addEventListener('input', debounce((e) => {
    state.searchQuery = e.target.value.trim();
    
    // Show/hide clear button
    if (state.searchQuery) {
        clearSearchBtn.style.display = 'flex';
    } else {
        clearSearchBtn.style.display = 'none';
    }
    
    renderTimeline();
}, 200));

clearSearchBtn.addEventListener('click', () => {
    searchInput.value = '';
    state.searchQuery = '';
    clearSearchBtn.style.display = 'none';
    renderTimeline();
});

// Selection actions buttons
document.getElementById('tweet-selected-btn').addEventListener('click', () => {
    openTweetModalMultiple();
});

document.getElementById('clear-selection-btn').addEventListener('click', () => {
    clearSelection();
});

// Retry button (for error states)
document.getElementById('retry-btn').addEventListener('click', () => {
    fetchReleases(true);
});

// Reset filters button (for empty states)
document.getElementById('reset-filters-btn').addEventListener('click', () => {
    // Reset search
    searchInput.value = '';
    state.searchQuery = '';
    clearSearchBtn.style.display = 'none';
    
    // Reset tag pills
    document.querySelectorAll('.filter-pills .pill').forEach(btn => {
        if (btn.dataset.filter === 'all') {
            btn.classList.add('active');
        } else {
            btn.classList.remove('active');
        }
    });
    state.activeFilter = 'all';
    
    renderTimeline();
});

// Initialize on DOM Load
document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    fetchReleases();
});
