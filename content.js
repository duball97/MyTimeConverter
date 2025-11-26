const LOCAL_TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;

const tzMap = {
  EST: "America/New_York",
  EDT: "America/New_York",
  ET:  "America/New_York",
  PST: "America/Los_Angeles",
  PDT: "America/Los_Angeles",
  CST: "America/Chicago",
  CDT: "America/Chicago",
  MST: "America/Denver",
  MDT: "America/Denver"
};

// Matches ONLY times with timezone (safe)
// Handles normal spaces, non-breaking spaces (\u00A0), and other whitespace
const TZ_TIME_REGEX = /\b(\d{1,2})(?::(\d{2}))?[\s\u00A0]+(AM|PM)[\s\u00A0]+(EST|EDT|ET|PST|PDT|CST|CDT|MST|MDT)\b/gi;

// Avoid double insertion
const PROCESSED = new WeakSet();

function computeLocalTime(hour, minute, ampm, zone) {
  minute = minute || "00";
  hour = parseInt(hour, 10);
  minute = parseInt(minute, 10);
  
  // Convert to 24-hour format
  if (ampm.toUpperCase() === "PM" && hour !== 12) hour += 12;
  if (ampm.toUpperCase() === "AM" && hour === 12) hour = 0;
  
  const srcTZ = tzMap[zone.toUpperCase()];
  if (!srcTZ) return null;
  
  try {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const day = now.getDate();
    
    // Create a date string representing the time in source timezone
    // We'll construct it by finding the UTC time that represents this time in source TZ
    const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`;
    
    // Try to find the UTC time that when formatted in source TZ gives us our target time
    // We'll search around today's date
    const baseUTC = Date.UTC(year, month, day, hour, minute);
    
    // Search for the correct UTC time (±12 hours)
    for (let offset = -12 * 60; offset <= 12 * 60; offset += 15) {
      const testUTC = new Date(baseUTC + offset * 60000);
      const formatted = testUTC.toLocaleString('en-US', {
        timeZone: srcTZ,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      });
      
      const match = formatted.match(/(\d{1,2}):(\d{2})/);
      if (match) {
        const srcH = parseInt(match[1], 10);
        const srcM = parseInt(match[2], 10);
        
        if (srcH === hour && srcM === minute) {
          // Found it! Now convert to local timezone
          return testUTC.toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit'
          });
        }
      }
    }
    
    // Fallback: simpler calculation
    const localDate = new Date(year, month, day, hour, minute);
    const srcDateStr = localDate.toLocaleString('en-US', { timeZone: srcTZ });
    const localDateStr = localDate.toLocaleString('en-US', { timeZone: LOCAL_TZ });
    
    const srcDate = new Date(srcDateStr);
    const localDate2 = new Date(localDateStr);
    const diff = localDate2.getTime() - srcDate.getTime();
    
    const result = new Date(localDate.getTime() + diff);
    return result.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch (e) {
    return null;
  }
}

// Create tooltip element (singleton)
let tooltip = null;
function getTooltip() {
  if (!tooltip) {
    tooltip = document.createElement("div");
    tooltip.id = "time-converter-tooltip";
    tooltip.style.cssText = `
      position: absolute;
      background: #10b981;
      color: white;
      padding: 8px 14px;
      border-radius: 12px;
      font-size: 13px;
      font-family: 'Poppins', sans-serif;
      font-weight: 600;
      pointer-events: none;
      z-index: 10000;
      opacity: 0;
      transition: opacity 0.2s;
      white-space: nowrap;
      box-shadow: 0 4px 12px rgba(16, 185, 129, 0.4);
    `;
    document.body.appendChild(tooltip);
  }
  return tooltip;
}

function showTooltip(badge, localTime) {
  const tooltipEl = getTooltip();
  tooltipEl.textContent = `Local time: ${localTime}`;
  tooltipEl.style.opacity = "1";
  
  const rect = badge.getBoundingClientRect();
  const scrollX = window.pageXOffset || document.documentElement.scrollLeft;
  const scrollY = window.pageYOffset || document.documentElement.scrollTop;
  
  let left = rect.right + 8 + scrollX;
  let top = rect.top + (rect.height / 2) + scrollY;
  
  // Adjust if tooltip would go off screen
  if (left + tooltipEl.offsetWidth > window.innerWidth + scrollX) {
    left = rect.left - tooltipEl.offsetWidth - 8 + scrollX;
  }
  if (top + tooltipEl.offsetHeight > window.innerHeight + scrollY) {
    top = rect.top - tooltipEl.offsetHeight + scrollY;
  }
  
  tooltipEl.style.left = left + "px";
  tooltipEl.style.top = top + "px";
}

function hideTooltip() {
  if (tooltip) {
    tooltip.style.opacity = "0";
  }
}

function createBadge(localTime) {
  const badge = document.createElement("span");
  badge.textContent = "⏱️";
  badge.style.cursor = "pointer";
  badge.style.marginLeft = "4px";
  badge.style.fontSize = "12px";
  badge.style.opacity = "0.7";
  badge.style.display = "inline-block";
  badge.style.position = "relative";
  
  badge.setAttribute('data-local-time', localTime);
  
  badge.addEventListener('mouseenter', (e) => {
    showTooltip(badge, localTime);
  });
  
  badge.addEventListener('mouseleave', () => {
    hideTooltip();
  });
  
  return badge;
}

function processTextNode(node) {
  // Skip if already processed, not in DOM, or parent is already processed
  if (PROCESSED.has(node) || !node.parentNode) return;
  
  // Skip if parent has data attribute indicating it's already been processed
  let parent = node.parentNode;
  while (parent && parent !== document.body) {
    if (parent.hasAttribute && parent.hasAttribute('data-time-converted')) {
      return;
    }
    // Also check if parent contains clock icons (already processed)
    if (parent.querySelector && parent.querySelector('[data-local-time]')) {
      return;
    }
    parent = parent.parentNode;
  }
  
  const text = node.nodeValue;
  if (!text || text.trim().length === 0) return;
  
  // Reset regex and test
  TZ_TIME_REGEX.lastIndex = 0;
  if (!TZ_TIME_REGEX.test(text)) return;
  TZ_TIME_REGEX.lastIndex = 0;

  // Check if this text node is already inside a converted container
  if (node.parentElement && node.parentElement.hasAttribute('data-time-converted')) {
    return;
  }

  const container = document.createElement("span");
  container.setAttribute('data-time-converted', 'true');
  PROCESSED.add(container);

  let lastIndex = 0;
  let match;
  let hasMatches = false;

  while ((match = TZ_TIME_REGEX.exec(text)) !== null) {
    hasMatches = true;
    const [full, hour, minute, ampm, zone] = match;

    // Add text before match
    if (match.index > lastIndex) {
      const textBefore = document.createTextNode(text.slice(lastIndex, match.index));
      container.appendChild(textBefore);
      PROCESSED.add(textBefore);
    }

    // Add the matched original text
    const timeSpan = document.createElement("span");
    timeSpan.textContent = full;
    container.appendChild(timeSpan);

    // Compute local
    const localTime = computeLocalTime(hour, minute, ampm, zone);

    if (localTime) {
      container.appendChild(createBadge(localTime));
    }

    lastIndex = match.index + full.length;
  }

  // Add the remaining text
  if (lastIndex < text.length) {
    const textAfter = document.createTextNode(text.slice(lastIndex));
    container.appendChild(textAfter);
    PROCESSED.add(textAfter);
  }

  // Only replace if we actually found matches and created content
  if (hasMatches && container.childNodes.length > 0) {
    try {
      // Mark all child nodes as processed BEFORE replacing
      Array.from(container.childNodes).forEach(child => {
        PROCESSED.add(child);
      });
      
      node.replaceWith(container);
      PROCESSED.add(node); // Mark original node as processed too
      PROCESSED.add(container);
    } catch (e) {
      // Node might have been removed, ignore
    }
  }
}

function walk(root) {
  if (!root || PROCESSED.has(root)) return;
  
  // Skip if this element is already converted
  if (root.hasAttribute && root.hasAttribute('data-time-converted')) return;

  try {
    const walker = document.createTreeWalker(
      root,
      NodeFilter.SHOW_TEXT,
      {
        acceptNode: function(node) {
          // Skip nodes that are already processed
          if (PROCESSED.has(node)) return NodeFilter.FILTER_REJECT;
          
          // Skip if inside a converted container
          let parent = node.parentNode;
          while (parent && parent !== root) {
            if (parent.hasAttribute && parent.hasAttribute('data-time-converted')) {
              return NodeFilter.FILTER_REJECT;
            }
            if (PROCESSED.has(parent)) return NodeFilter.FILTER_REJECT;
            parent = parent.parentNode;
          }
          return NodeFilter.FILTER_ACCEPT;
        }
      }
    );

    const nodesToProcess = [];
    let node;
    while ((node = walker.nextNode())) {
      if (!PROCESSED.has(node)) {
        nodesToProcess.push(node);
      }
    }

    // Process all nodes
    nodesToProcess.forEach(processTextNode);

    // Process shadow DOMs if any
    if (root.shadowRoot) {
      walk(root.shadowRoot);
    }

    // Check child elements for shadow roots
    if (root.querySelectorAll) {
      root.querySelectorAll('*').forEach(el => {
        if (el.shadowRoot && !PROCESSED.has(el.shadowRoot)) {
          walk(el.shadowRoot);
        }
      });
    }
  } catch (e) {
    // Silently handle errors
  }
}

// Wait for DOM to be ready and run multiple scans for React content
function initialScan() {
  if (document.body) {
    walk(document.body);
  }
}

if (document.body) {
  initialScan();
  // Also scan after short delay for React content
  setTimeout(initialScan, 500);
  setTimeout(initialScan, 1500);
} else {
  document.addEventListener('DOMContentLoaded', () => {
    initialScan();
    setTimeout(initialScan, 500);
    setTimeout(initialScan, 1500);
  });
}

// Observe dynamic pages (Resy) with debouncing
let timeoutId = null;
const observer = new MutationObserver(mutations => {
  // Debounce to avoid excessive processing
  if (timeoutId) clearTimeout(timeoutId);
  
  timeoutId = setTimeout(() => {
    try {
      const nodesToProcess = new Set();
      
      for (const m of mutations) {
        for (const n of m.addedNodes) {
          // Skip if already processed or in a converted container
          if (n.hasAttribute && n.hasAttribute('data-time-converted')) continue;
          
          if (n.nodeType === Node.TEXT_NODE && n.parentNode && !PROCESSED.has(n)) {
            // Check if parent is converted
            let parent = n.parentNode;
            let skip = false;
            while (parent && parent !== document.body) {
              if (parent.hasAttribute && parent.hasAttribute('data-time-converted')) {
                skip = true;
                break;
              }
              parent = parent.parentNode;
            }
            if (!skip) {
              nodesToProcess.add(n);
            }
          } else if (n.nodeType === Node.ELEMENT_NODE && n.parentNode) {
            // For elements, walk all text nodes inside (but skip converted containers)
            if (!n.hasAttribute || !n.hasAttribute('data-time-converted')) {
              const textNodes = [];
              const walker = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
              let txtNode;
              while ((txtNode = walker.nextNode())) {
                if (!PROCESSED.has(txtNode)) {
                  // Check if in converted container
                  let parent = txtNode.parentNode;
                  let skip = false;
                  while (parent && parent !== n) {
                    if (parent.hasAttribute && parent.hasAttribute('data-time-converted')) {
                      skip = true;
                      break;
                    }
                    parent = parent.parentNode;
                  }
                  if (!skip) {
                    textNodes.push(txtNode);
                  }
                }
              }
              textNodes.forEach(processTextNode);
            }
          }
        }
      }
      
      nodesToProcess.forEach(processTextNode);
    } catch (e) {
      // Silently handle errors
    }
  }, 100);
});

if (document.body) {
  observer.observe(document.body, { childList: true, subtree: true });
}
