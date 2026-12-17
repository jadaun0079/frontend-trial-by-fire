/**
 * Workspace Studio Ops — All Work Dashboard
 * Vanilla ES Module managing data loading, deadline intelligence,
 * priority sorting, search/filtering, dataset modes, and theme persistence.
 */

const STATUS_LABELS = {
  todo: "To do",
  in_progress: "In progress",
  client_review: "Client review",
  blocked: "Blocked",
  done: "Done",
};

const PRIORITY_LABELS = {
  urgent: "Urgent",
  high: "High",
  normal: "Normal",
  low: "Low",
};

const PRIORITY_RANK = {
  urgent: 0,
  high: 1,
  normal: 2,
  low: 3,
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const THEME_STORAGE_KEY = "workspace-theme";
const ATTENTION_COLLAPSE_LIMIT = 9;

const state = {
  today: "",
  rawItems: [],
  peopleMap: new Map(),
  clientsMeta: [],
  datasetMode: "normal", // "normal" | "empty" | "overloaded"
  attentionTab: "all", // "all" | "overdue" | "blocked"
  attentionExpanded: false,
  filters: {
    search: "",
    status: "all",
    priority: "all",
    client: "all",
    overdueOnly: false,
  },
  sortBy: "priority_desc",
};

// ============================================================================
// DOM References
// ============================================================================
const dom = {
  themeToggle: document.getElementById("theme-toggle"),
  navSearchBtn: document.getElementById("nav-search-btn"),
  refDatePill: document.getElementById("ref-date-pill"),
  workOverview: document.getElementById("work-overview"),
  modeButtons: document.querySelectorAll(".seg-btn[data-mode]"),
  errorState: document.getElementById("error-state"),
  errorMessage: document.getElementById("error-message"),
  retryLoadBtn: document.getElementById("retry-load-btn"),
  datasetEmptyState: document.getElementById("dataset-empty-state"),
  resetNormalBtn: document.getElementById("reset-normal-btn"),
  dashboardContent: document.getElementById("dashboard-content"),

  kpiTotal: document.getElementById("kpi-total"),
  kpiTotalMeta: document.getElementById("kpi-total-meta"),
  kpiOverdue: document.getElementById("kpi-overdue"),
  kpiOverdueMeta: document.getElementById("kpi-overdue-meta"),
  kpiBlocked: document.getElementById("kpi-blocked"),
  kpiBlockedMeta: document.getElementById("kpi-blocked-meta"),
  kpiCompleted: document.getElementById("kpi-completed"),
  kpiCompletedMeta: document.getElementById("kpi-completed-meta"),
  kpiCards: document.querySelectorAll(".kpi-card[data-kpi-filter]"),

  attentionCount: document.getElementById("attention-count"),
  attentionTabs: document.querySelectorAll(".tab-pill[data-attention-tab]"),
  attentionGrid: document.getElementById("attention-grid"),
  attentionFooter: document.getElementById("attention-footer"),
  toggleAttentionBtn: document.getElementById("toggle-attention-btn"),

  clientsCount: document.getElementById("clients-count"),
  clientProgressGrid: document.getElementById("client-progress-grid"),

  resultsCount: document.getElementById("results-count"),
  searchInput: document.getElementById("search-input"),
  clearSearchBtn: document.getElementById("clear-search-btn"),
  filterStatus: document.getElementById("filter-status"),
  filterPriority: document.getElementById("filter-priority"),
  filterClient: document.getElementById("filter-client"),
  sortSelect: document.getElementById("sort-select"),
  clearFiltersBtn: document.getElementById("clear-filters-btn"),
  activeFilters: document.getElementById("active-filters"),
  noResultsState: document.getElementById("no-results-state"),
  noResultsClearBtn: document.getElementById("no-results-clear-btn"),
  tableWrap: document.getElementById("table-wrap"),
  jobsTbody: document.getElementById("jobs-tbody"),
  jobsCards: document.getElementById("jobs-cards"),
};

// ============================================================================
// Utilities: Escaping, Date Parsing, ID Parsing
// ============================================================================
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[ch]);
}

function parseIsoDateUTC(iso) {
  if (!iso || typeof iso !== "string") return null;
  const parts = iso.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  const [year, month, day] = parts;
  return Date.UTC(year, month - 1, day);
}

function addDaysIso(iso, deltaDays) {
  const ms = parseIsoDateUTC(iso);
  if (ms === null) return iso;
  const d = new Date(ms + deltaDays * 86400000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatDueDate(iso) {
  if (!iso) return "No due date";
  const parts = iso.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return iso;
  const [, month, day] = parts;
  return `${MONTHS[month - 1]} ${day}`;
}

function diffDays(targetIso, referenceIso) {
  const t = parseIsoDateUTC(targetIso);
  const r = parseIsoDateUTC(referenceIso);
  if (t === null || r === null) return null;
  return Math.round((t - r) / 86400000);
}

function extractNumericId(id) {
  const match = String(id || "").match(/(\d+)/);
  return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER;
}

// ============================================================================
// Deadline & Attention Intelligence
// ============================================================================
function classifyDeadline(item, today) {
  if (item.status === "done") {
    return {
      kind: "completed",
      label: "Completed",
      cssClass: "due-completed",
      daysDelta: diffDays(item.due, today),
      isOverdue: false,
    };
  }

  const delta = diffDays(item.due, today);
  if (delta === null) {
    return {
      kind: "upcoming",
      label: "Unscheduled",
      cssClass: "due-upcoming",
      daysDelta: null,
      isOverdue: false,
    };
  }

  if (delta < 0) {
    const abs = Math.abs(delta);
    return {
      kind: "overdue",
      label: `${abs}d overdue`,
      cssClass: "due-overdue",
      daysDelta: delta,
      isOverdue: true,
    };
  }

  if (delta === 0) {
    return {
      kind: "due_today",
      label: "Due today",
      cssClass: "due-today",
      daysDelta: 0,
      isOverdue: false,
    };
  }

  if (delta === 1) {
    return {
      kind: "due_tomorrow",
      label: "Due tomorrow",
      cssClass: "due-tomorrow",
      daysDelta: 1,
      isOverdue: false,
    };
  }

  return {
    kind: "upcoming",
    label: `In ${delta}d`,
    cssClass: "due-upcoming",
    daysDelta: delta,
    isOverdue: false,
  };
}

function getAttentionInfo(item, today) {
  const deadline = classifyDeadline(item, today);
  const isOverdue = deadline.isOverdue;
  const isBlocked = item.status === "blocked";

  if (!isOverdue && !isBlocked) return null;

  let reason = "";
  if (isOverdue && isBlocked) {
    const abs = Math.abs(deadline.daysDelta);
    reason = `Blocked & ${abs} day${abs === 1 ? "" : "s"} past due date`;
  } else if (isOverdue) {
    const abs = Math.abs(deadline.daysDelta);
    reason = `Past due by ${abs} day${abs === 1 ? "" : "s"} (${STATUS_LABELS[item.status] || item.status})`;
  } else {
    reason = `Status is Blocked (${deadline.label.toLowerCase()})`;
  }

  return { isOverdue, isBlocked, deadline, reason };
}

// ============================================================================
// Dataset Mode Derivation (Normal / Empty / Overloaded 5x)
// ============================================================================
function getActiveItems() {
  if (state.datasetMode === "empty") {
    return [];
  }

  if (state.datasetMode === "normal") {
    return state.rawItems.map((item) => ({ ...item, owners: [...(item.owners || [])] }));
  }

  // Overloaded: 5x derived deterministically from original 50 items = 250 items
  const expanded = [];
  const totalCopies = 5;
  const baseCount = state.rawItems.length;
  const dayOffsets = [0, 1, -1, 2, 3];

  for (let cycle = 0; cycle < totalCopies; cycle += 1) {
    for (let idx = 0; idx < baseCount; idx += 1) {
      const src = state.rawItems[idx];
      const seqNumber = 101 + cycle * baseCount + idx;
      const offset = cycle === 0 ? 0 : dayOffsets[(cycle + idx) % dayOffsets.length];
      expanded.push({
        ...src,
        id: `WRD-${seqNumber}`,
        owners: [...(src.owners || [])],
        due: src.due ? addDaysIso(src.due, offset) : src.due,
      });
    }
  }
  return expanded;
}

// ============================================================================
// Deterministic Sorting
// ============================================================================
function compareDatesAsc(aDue, bDue) {
  const aMs = parseIsoDateUTC(aDue);
  const bMs = parseIsoDateUTC(bDue);
  if (aMs === null && bMs === null) return 0;
  if (aMs === null) return 1;
  if (bMs === null) return -1;
  return aMs - bMs;
}

function compareDatesDesc(aDue, bDue) {
  const aMs = parseIsoDateUTC(aDue);
  const bMs = parseIsoDateUTC(bDue);
  if (aMs === null && bMs === null) return 0;
  if (aMs === null) return 1;
  if (bMs === null) return -1;
  return bMs - aMs;
}

function sortItems(items, sortBy) {
  const copy = [...items];
  copy.sort((a, b) => {
    const aPri = PRIORITY_RANK[a.priority] ?? 99;
    const bPri = PRIORITY_RANK[b.priority] ?? 99;

    if (sortBy === "priority_desc") {
      if (aPri !== bPri) return aPri - bPri;
      const dateCmp = compareDatesAsc(a.due, b.due);
      if (dateCmp !== 0) return dateCmp;
      return extractNumericId(a.id) - extractNumericId(b.id);
    }

    if (sortBy === "priority_asc") {
      if (aPri !== bPri) return bPri - aPri;
      const dateCmp = compareDatesAsc(a.due, b.due);
      if (dateCmp !== 0) return dateCmp;
      return extractNumericId(a.id) - extractNumericId(b.id);
    }

    if (sortBy === "due_asc") {
      const dateCmp = compareDatesAsc(a.due, b.due);
      if (dateCmp !== 0) return dateCmp;
      if (aPri !== bPri) return aPri - bPri;
      return extractNumericId(a.id) - extractNumericId(b.id);
    }

    if (sortBy === "due_desc") {
      const dateCmp = compareDatesDesc(a.due, b.due);
      if (dateCmp !== 0) return dateCmp;
      if (aPri !== bPri) return aPri - bPri;
      return extractNumericId(a.id) - extractNumericId(b.id);
    }

    if (sortBy === "oldest") {
      return extractNumericId(a.id) - extractNumericId(b.id);
    }

    return 0;
  });
  return copy;
}

// ============================================================================
// Filtering
// ============================================================================
function matchesSearch(item, query) {
  if (!query) return true;
  const q = query.trim().toLowerCase();
  if (!q) return true;

  const ownerStrings = (item.owners || []).flatMap((initials) => {
    const person = state.peopleMap.get(initials);
    return person ? [initials, person.name, person.role] : [initials];
  });

  const haystack = [
    item.id,
    item.title,
    item.client,
    item.brand,
    item.type,
    ...ownerStrings,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  return haystack.includes(q);
}

function applyFilters(items) {
  const { search, status, priority, client, overdueOnly } = state.filters;
  return items.filter((item) => {
    if (!matchesSearch(item, search)) return false;
    if (status !== "all" && item.status !== status) return false;
    if (priority !== "all" && item.priority !== priority) return false;
    if (client !== "all" && item.client !== client) return false;
    if (overdueOnly) {
      const dl = classifyDeadline(item, state.today);
      if (!dl.isOverdue) return false;
    }
    return true;
  });
}

// ============================================================================
// Rendering Helpers
// ============================================================================
function renderOwnersHtml(owners) {
  if (!owners || owners.length === 0) {
    return `<span class="owner-chip">—</span>`;
  }
  return `<span class="owners-list">${owners
    .map((initials) => {
      const person = state.peopleMap.get(initials);
      const titleAttr = person ? `${escapeHtml(person.name)} · ${escapeHtml(person.role)}` : escapeHtml(initials);
      return `<span class="owner-chip" title="${titleAttr}">${escapeHtml(initials)}</span>`;
    })
    .join("")}</span>`;
}

function renderPriorityBadge(priority) {
  const label = PRIORITY_LABELS[priority] || priority;
  return `<span class="badge priority-${escapeHtml(priority)}"><span class="badge-dot" aria-hidden="true"></span>${escapeHtml(label)}</span>`;
}

function renderStatusBadge(status) {
  const label = STATUS_LABELS[status] || status;
  return `<span class="badge status-${escapeHtml(status)}">${escapeHtml(label)}</span>`;
}

function renderDueCell(item) {
  const dl = classifyDeadline(item, state.today);
  return `
    <div class="due-stack">
      <span class="due-date-mono">${escapeHtml(formatDueDate(item.due))}</span>
      <span class="due-badge ${dl.cssClass}">${escapeHtml(dl.label)}</span>
    </div>`;
}

// ============================================================================
// Section Renderers
// ============================================================================
function renderKpis(items) {
  const total = items.length;
  let overdue = 0;
  let blocked = 0;
  let completed = 0;

  for (const item of items) {
    if (item.status === "done") {
      completed += 1;
    } else {
      if (item.status === "blocked") blocked += 1;
      if (item.due && item.due < state.today) overdue += 1;
    }
  }

  const pct = total > 0 ? Math.round((completed / total) * 100) : 0;

  dom.kpiTotal.textContent = String(total);
  dom.kpiTotalMeta.textContent = `Across ${state.clientsMeta.length || 5} clients`;

  dom.kpiOverdue.textContent = String(overdue);
  dom.kpiOverdueMeta.textContent = overdue === 1 ? "1 deliverable past due" : `${overdue} deliverables past due`;

  dom.kpiBlocked.textContent = String(blocked);
  dom.kpiBlockedMeta.textContent = blocked === 1 ? "1 item awaiting unblock" : `${blocked} items awaiting unblock`;

  dom.kpiCompleted.textContent = String(completed);
  dom.kpiCompletedMeta.textContent = `${pct}% completion rate`;

  // Subtle entrance micro-animation on KPI value updates
  for (const el of [dom.kpiTotal, dom.kpiOverdue, dom.kpiBlocked, dom.kpiCompleted]) {
    el.classList.remove("is-updating");
    void el.offsetWidth;
    el.classList.add("is-updating");
  }

  // Sync active KPI card highlight
  dom.kpiCards.forEach((card) => {
    const filterType = card.dataset.kpiFilter;
    const isSelected =
      (filterType === "overdue" && state.filters.overdueOnly) ||
      (filterType === "blocked" && state.filters.status === "blocked" && !state.filters.overdueOnly) ||
      (filterType === "done" && state.filters.status === "done" && !state.filters.overdueOnly);
    card.classList.toggle("is-selected", isSelected);
  });

  // Update overview line
  const modeLabel = state.datasetMode.charAt(0).toUpperCase() + state.datasetMode.slice(1);
  dom.workOverview.textContent = `${modeLabel} mode · ${total} total jobs · ${overdue} overdue · ${blocked} blocked · ${completed} completed`;
}

function renderNeedsAttention(items) {
  const attentionItems = [];
  for (const item of items) {
    const info = getAttentionInfo(item, state.today);
    if (info) {
      attentionItems.push({ item, info });
    }
  }

  // Sort: Urgent first, then both overdue+blocked, then overdue, then blocked, then nearest due
  attentionItems.sort((a, b) => {
    const aPri = PRIORITY_RANK[a.item.priority] ?? 99;
    const bPri = PRIORITY_RANK[b.item.priority] ?? 99;
    if (aPri !== bPri) return aPri - bPri;
    const aBoth = a.info.isOverdue && a.info.isBlocked ? 0 : 1;
    const bBoth = b.info.isOverdue && b.info.isBlocked ? 0 : 1;
    if (aBoth !== bBoth) return aBoth - bBoth;
    const dateCmp = compareDatesAsc(a.item.due, b.item.due);
    if (dateCmp !== 0) return dateCmp;
    return extractNumericId(a.item.id) - extractNumericId(b.item.id);
  });

  const overdueCount = attentionItems.filter((x) => x.info.isOverdue).length;
  const blockedCount = attentionItems.filter((x) => x.info.isBlocked).length;

  dom.attentionCount.textContent = String(attentionItems.length);
  dom.attentionTabs.forEach((tab) => {
    const t = tab.dataset.attentionTab;
    if (t === "all") tab.textContent = `All (${attentionItems.length})`;
    if (t === "overdue") tab.textContent = `Overdue (${overdueCount})`;
    if (t === "blocked") tab.textContent = `Blocked (${blockedCount})`;
    const active = state.attentionTab === t;
    tab.classList.toggle("is-active", active);
    tab.setAttribute("aria-selected", String(active));
  });

  const filtered = attentionItems.filter(({ info }) => {
    if (state.attentionTab === "overdue") return info.isOverdue;
    if (state.attentionTab === "blocked") return info.isBlocked;
    return true;
  });

  if (filtered.length === 0) {
    dom.attentionGrid.innerHTML = `<div class="attention-empty">No ${state.attentionTab === "all" ? "overdue or blocked" : state.attentionTab} items right now.</div>`;
    dom.attentionFooter.hidden = true;
    return;
  }

  const shouldCollapse = filtered.length > ATTENTION_COLLAPSE_LIMIT && !state.attentionExpanded;
  const visible = shouldCollapse ? filtered.slice(0, ATTENTION_COLLAPSE_LIMIT) : filtered;

  dom.attentionGrid.innerHTML = visible
    .map(({ item, info }) => {
      const cardClass = !info.isOverdue && info.isBlocked ? "attention-card is-blocked-only" : "attention-card";
      const flags = [];
      if (info.isOverdue) {
        flags.push(`<span class="badge due-overdue">${escapeHtml(info.deadline.label)}</span>`);
      }
      if (info.isBlocked) {
        flags.push(`<span class="badge status-blocked">Blocked</span>`);
      }

      return `
        <article class="attention-card ${cardClass}">
          <div class="attention-card-top">
            <div class="attention-flags">
              ${flags.join("")}
              ${renderPriorityBadge(item.priority)}
            </div>
            <span class="job-id">${escapeHtml(item.id)}</span>
          </div>
          <h3 class="attention-title">${escapeHtml(item.title)}</h3>
          <div class="attention-reason">${escapeHtml(info.reason)}</div>
          <div class="attention-meta">
            <span><strong>${escapeHtml(item.client)}</strong> · ${escapeHtml(formatDueDate(item.due))}</span>
            ${renderOwnersHtml(item.owners)}
          </div>
        </article>`;
    })
    .join("");

  if (filtered.length > ATTENTION_COLLAPSE_LIMIT) {
    dom.attentionFooter.hidden = false;
    dom.toggleAttentionBtn.textContent = state.attentionExpanded
      ? "Show fewer attention items"
      : `Show all ${filtered.length} attention items`;
  } else {
    dom.attentionFooter.hidden = true;
  }
}

function renderClientProgress(items) {
  const clientOrder = state.clientsMeta.length
    ? state.clientsMeta.map((c) => c.name)
    : [...new Set(items.map((i) => i.client))];

  const statsMap = new Map();
  for (const name of clientOrder) {
    const meta = state.clientsMeta.find((c) => c.name === name);
    statsMap.set(name, {
      name,
      brands: meta ? meta.brands : [],
      total: 0,
      completed: 0,
      overdue: 0,
      blocked: 0,
    });
  }

  for (const item of items) {
    if (!statsMap.has(item.client)) {
      statsMap.set(item.client, { name: item.client, brands: [], total: 0, completed: 0, overdue: 0, blocked: 0 });
    }
    const entry = statsMap.get(item.client);
    entry.total += 1;
    if (item.status === "done") {
      entry.completed += 1;
    } else {
      if (item.status === "blocked") entry.blocked += 1;
      if (item.due && item.due < state.today) entry.overdue += 1;
    }
  }

  const list = [...statsMap.values()];
  dom.clientsCount.textContent = String(list.length);

  dom.clientProgressGrid.innerHTML = list
    .map((c) => {
      const remaining = c.total - c.completed;
      const pct = c.total > 0 ? Math.round((c.completed / c.total) * 100) : 0;
      const isActive = state.filters.client === c.name;
      const alerts = [];
      if (c.overdue > 0) alerts.push(`${c.overdue} overdue`);
      if (c.blocked > 0) alerts.push(`${c.blocked} blocked`);

      return `
        <button type="button" class="client-card ${isActive ? "is-active" : ""}" data-client-card="${escapeHtml(c.name)}" aria-pressed="${isActive}">
          <div class="client-card-head">
            <div>
              <h3 class="client-name">${escapeHtml(c.name)}</h3>
              <div class="client-brands">${escapeHtml(c.brands.join(" · ") || "Active account")}</div>
            </div>
            <span class="client-pct">${pct}%</span>
          </div>
          <div class="progress-track" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="${escapeHtml(c.name)} completion">
            <div class="progress-fill" style="width: ${pct}%"></div>
          </div>
          <div class="client-stats">
            <span>${c.completed}/${c.total} done</span>
            <span>${remaining} left</span>
          </div>
          ${alerts.length ? `<div class="client-alert-line">${escapeHtml(alerts.join(" · "))}</div>` : ""}
        </button>`;
    })
    .join("");
}

function renderActiveFilterChips() {
  const chips = [];
  const { search, status, priority, client, overdueOnly } = state.filters;

  if (search.trim()) chips.push({ key: "search", label: `Search: "${search.trim()}"` });
  if (overdueOnly) chips.push({ key: "overdueOnly", label: "Overdue only" });
  if (status !== "all") chips.push({ key: "status", label: `Status: ${STATUS_LABELS[status] || status}` });
  if (priority !== "all") chips.push({ key: "priority", label: `Priority: ${PRIORITY_LABELS[priority] || priority}` });
  if (client !== "all") chips.push({ key: "client", label: `Client: ${client}` });

  const hasFilters = chips.length > 0;
  dom.clearFiltersBtn.hidden = !hasFilters;
  dom.activeFilters.hidden = !hasFilters;

  if (!hasFilters) {
    dom.activeFilters.innerHTML = "";
    return;
  }

  dom.activeFilters.innerHTML = chips
    .map(
      (chip) => `
      <span class="filter-chip">
        <span>${escapeHtml(chip.label)}</span>
        <button type="button" class="filter-chip-x" data-remove-filter="${escapeHtml(chip.key)}" aria-label="Remove ${escapeHtml(chip.label)}">×</button>
      </span>`
    )
    .join("");
}

function renderAllJobs(allItems) {
  const filtered = applyFilters(allItems);
  const sorted = sortItems(filtered, state.sortBy);

  dom.resultsCount.textContent =
    filtered.length === allItems.length
      ? `${allItems.length} jobs`
      : `${filtered.length} of ${allItems.length} jobs`;

  renderActiveFilterChips();

  if (sorted.length === 0) {
    dom.tableWrap.hidden = true;
    dom.jobsCards.hidden = true;
    dom.noResultsState.hidden = false;
    dom.jobsTbody.innerHTML = "";
    dom.jobsCards.innerHTML = "";
    return;
  }

  dom.noResultsState.hidden = true;
  dom.tableWrap.hidden = false;
  dom.jobsCards.hidden = false;

  // Desktop Table Rows
  dom.jobsTbody.innerHTML = sorted
    .map((item) => {
      const doneClass = item.status === "done" ? "is-done" : "";
      return `
        <tr class="${doneClass}">
          <td class="job-id">${escapeHtml(item.id)}</td>
          <td class="job-title-cell">
            <span class="job-title-text">${escapeHtml(item.title)}</span>
          </td>
          <td>
            <div class="client-stack">
              <span class="client-main">${escapeHtml(item.client)}</span>
              <span class="brand-sub">${escapeHtml(item.brand || "—")}</span>
            </div>
          </td>
          <td class="job-type-text">${escapeHtml(item.type || "—")}</td>
          <td>${renderStatusBadge(item.status)}</td>
          <td>${renderPriorityBadge(item.priority)}</td>
          <td>${renderOwnersHtml(item.owners)}</td>
          <td class="due-cell">${renderDueCell(item)}</td>
        </tr>`;
    })
    .join("");

  // Mobile Job Cards
  dom.jobsCards.innerHTML = sorted
    .map((item) => {
      const doneClass = item.status === "done" ? "is-done" : "";
      return `
        <article class="job-card ${doneClass}">
          <div class="job-card-top">
            <span class="job-id">${escapeHtml(item.id)}</span>
            <div class="job-card-badges">
              ${renderPriorityBadge(item.priority)}
              ${renderStatusBadge(item.status)}
            </div>
          </div>
          <div class="job-title-text">${escapeHtml(item.title)}</div>
          <div class="client-stack">
            <span class="client-main">${escapeHtml(item.client)} · ${escapeHtml(item.brand || "—")}</span>
            <span class="brand-sub">${escapeHtml(item.type || "—")}</span>
          </div>
          <div class="job-card-meta">
            ${renderOwnersHtml(item.owners)}
            ${renderDueCell(item)}
          </div>
        </article>`;
    })
    .join("");
}

function renderDashboard() {
  const activeItems = getActiveItems();

  // Sync dataset mode buttons
  dom.modeButtons.forEach((btn) => {
    const isActive = btn.dataset.mode === state.datasetMode;
    btn.classList.toggle("is-active", isActive);
    btn.setAttribute("aria-checked", String(isActive));
  });

  if (state.datasetMode === "empty" || activeItems.length === 0) {
    dom.dashboardContent.hidden = true;
    dom.datasetEmptyState.hidden = false;
    dom.workOverview.textContent = "Empty mode · 0 total jobs · workspace cleared";
    return;
  }

  dom.datasetEmptyState.hidden = true;
  dom.dashboardContent.hidden = false;

  renderKpis(activeItems);
  renderNeedsAttention(activeItems);
  renderClientProgress(activeItems);
  renderAllJobs(activeItems);
}

// ============================================================================
// Filter & Theme Actions
// ============================================================================
function clearAllFilters() {
  state.filters.search = "";
  state.filters.status = "all";
  state.filters.priority = "all";
  state.filters.client = "all";
  state.filters.overdueOnly = false;

  dom.searchInput.value = "";
  dom.clearSearchBtn.hidden = true;
  dom.filterStatus.value = "all";
  dom.filterPriority.value = "all";
  dom.filterClient.value = "all";

  renderDashboard();
}

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  const isDark = theme === "dark";
  dom.themeToggle.setAttribute("aria-pressed", String(isDark));
  dom.themeToggle.setAttribute("aria-label", isDark ? "Switch to light theme" : "Switch to dark theme");
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch (e) {
    // Ignore storage errors in private browsing
  }
}

function populateClientFilterOptions() {
  const clients = state.clientsMeta.length
    ? state.clientsMeta.map((c) => c.name)
    : [...new Set(state.rawItems.map((i) => i.client))];

  dom.filterClient.innerHTML = [
    `<option value="all">All clients</option>`,
    ...clients.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`),
  ].join("");
}

// ============================================================================
// Event Listeners & Scroll Reveal
// ============================================================================
function setupEventListeners() {
  // Theme toggle
  dom.themeToggle.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme") || "dark";
    applyTheme(current === "dark" ? "light" : "dark");
  });

  // Dataset mode selector
  dom.modeButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      state.datasetMode = btn.dataset.mode;
      state.attentionExpanded = false;
      renderDashboard();
    });
  });

  dom.resetNormalBtn.addEventListener("click", () => {
    state.datasetMode = "normal";
    renderDashboard();
  });

  dom.retryLoadBtn.addEventListener("click", () => {
    loadData();
  });

  // KPI quick-filter clicks
  dom.kpiCards.forEach((card) => {
    card.addEventListener("click", () => {
      const target = card.dataset.kpiFilter;
      if (target === "all") {
        clearAllFilters();
      } else if (target === "overdue") {
        const next = !state.filters.overdueOnly;
        state.filters.overdueOnly = next;
        state.filters.status = "all";
        dom.filterStatus.value = "all";
        renderDashboard();
      } else if (target === "blocked" || target === "done") {
        const next = state.filters.status === target ? "all" : target;
        state.filters.status = next;
        state.filters.overdueOnly = false;
        dom.filterStatus.value = next;
        renderDashboard();
      }
      document.getElementById("all-jobs")?.scrollIntoView({ behavior: "smooth" });
    });
  });

  // Attention tabs & expand toggle
  dom.attentionTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      state.attentionTab = tab.dataset.attentionTab;
      state.attentionExpanded = false;
      renderNeedsAttention(getActiveItems());
    });
  });

  dom.toggleAttentionBtn.addEventListener("click", () => {
    state.attentionExpanded = !state.attentionExpanded;
    renderNeedsAttention(getActiveItems());
  });

  // Client card click -> filter All Jobs
  dom.clientProgressGrid.addEventListener("click", (e) => {
    const card = e.target.closest("[data-client-card]");
    if (!card) return;
    const clientName = card.dataset.clientCard;
    state.filters.client = state.filters.client === clientName ? "all" : clientName;
    dom.filterClient.value = state.filters.client;
    renderDashboard();
    document.getElementById("all-jobs")?.scrollIntoView({ behavior: "smooth" });
  });

  // Search input
  dom.searchInput.addEventListener("input", () => {
    state.filters.search = dom.searchInput.value;
    dom.clearSearchBtn.hidden = dom.searchInput.value.length === 0;
    renderAllJobs(getActiveItems());
  });

  dom.clearSearchBtn.addEventListener("click", () => {
    state.filters.search = "";
    dom.searchInput.value = "";
    dom.clearSearchBtn.hidden = true;
    dom.searchInput.focus();
    renderAllJobs(getActiveItems());
  });

  // Nav search button & `/` keyboard shortcut
  const focusSearch = () => {
    if (state.datasetMode === "empty") return;
    dom.searchInput.scrollIntoView({ behavior: "smooth", block: "center" });
    dom.searchInput.focus({ preventScroll: true });
  };

  dom.navSearchBtn.addEventListener("click", focusSearch);

  document.addEventListener("keydown", (e) => {
    const tag = document.activeElement?.tagName;
    const isTyping = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
    if ((e.key === "/" && !isTyping) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k")) {
      e.preventDefault();
      focusSearch();
    }
  });

  // Filter dropdowns & sort
  dom.filterStatus.addEventListener("change", () => {
    state.filters.status = dom.filterStatus.value;
    state.filters.overdueOnly = false;
    renderDashboard();
  });

  dom.filterPriority.addEventListener("change", () => {
    state.filters.priority = dom.filterPriority.value;
    renderAllJobs(getActiveItems());
  });

  dom.filterClient.addEventListener("change", () => {
    state.filters.client = dom.filterClient.value;
    renderDashboard();
  });

  dom.sortSelect.addEventListener("change", () => {
    state.sortBy = dom.sortSelect.value;
    renderAllJobs(getActiveItems());
  });

  dom.clearFiltersBtn.addEventListener("click", clearAllFilters);
  dom.noResultsClearBtn.addEventListener("click", clearAllFilters);

  // Active filter chip removal (event delegation)
  dom.activeFilters.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-remove-filter]");
    if (!btn) return;
    const key = btn.dataset.removeFilter;
    if (key === "search") {
      state.filters.search = "";
      dom.searchInput.value = "";
      dom.clearSearchBtn.hidden = true;
    } else if (key === "overdueOnly") {
      state.filters.overdueOnly = false;
    } else if (key === "status") {
      state.filters.status = "all";
      dom.filterStatus.value = "all";
    } else if (key === "priority") {
      state.filters.priority = "all";
      dom.filterPriority.value = "all";
    } else if (key === "client") {
      state.filters.client = "all";
      dom.filterClient.value = "all";
    }
    renderDashboard();
  });
}

function setupScrollReveal() {
  const topbar = document.querySelector(".topbar");
  if (topbar && typeof window.addEventListener === "function") {
    const onScroll = () => {
      topbar.classList.toggle("is-scrolled", window.scrollY > 10);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
  }

  const sections = document.querySelectorAll(".reveal-section");
  if (!("IntersectionObserver" in window)) {
    sections.forEach((s) => s.classList.add("is-visible"));
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      }
    },
    { threshold: 0.06, rootMargin: "0px 0px -24px 0px" }
  );

  sections.forEach((s) => observer.observe(s));
}

// ============================================================================
// Initialization
// ============================================================================
async function loadData() {
  dom.errorState.hidden = true;
  try {
    const [workRes, metaRes] = await Promise.all([
      fetch("data/work-items.json"),
      fetch("data/people-and-clients.json"),
    ]);

    if (!workRes.ok) {
      throw new Error(`Failed to load work-items.json (${workRes.status})`);
    }

    const workData = await workRes.json();
    const metaData = metaRes.ok ? await metaRes.json() : { people: [], clients: [] };

    state.today = workData.today || "";
    state.rawItems = Array.isArray(workData.items) ? workData.items : [];
    state.peopleMap = new Map((metaData.people || []).map((p) => [p.initials, p]));
    state.clientsMeta = Array.isArray(metaData.clients) ? metaData.clients : [];

    dom.refDatePill.textContent = state.today ? `Ref Date: ${formatDueDate(state.today)}, ${state.today.slice(0, 4)}` : "Ref Date: N/A";

    populateClientFilterOptions();
    renderDashboard();
  } catch (err) {
    dom.dashboardContent.hidden = true;
    dom.datasetEmptyState.hidden = true;
    dom.errorState.hidden = false;
    dom.errorMessage.textContent = `${err.message}. Serve this folder via HTTP (e.g. python -m http.server 8000) to load JSON data.`;
  }
}

function init() {
  const initialTheme = document.documentElement.getAttribute("data-theme") || "dark";
  applyTheme(initialTheme);
  setupEventListeners();
  setupScrollReveal();
  loadData();
}

init();
