# Frontend assignment: "What do I do first?"

This repo is a redesigned production studio work tracker (**All Work**) managing 50 jobs across 5 clients (`Sunrise Foods`, `Kestrel Motors`, `Bloom Skincare`, `Northwind Telecom`, and `Halo Jewellers`).

In the original screen, every row had identical visual weight, making overdue, blocked, and urgent deliverables hard to spot. The redesigned dashboard answers the three most critical 10 am questions in under 5 seconds:

1. **What needs my attention right now?** — Answered immediately by the **KPI Summary Cards** and the **Needs Attention** section, which surfaces overdue and blocked jobs at the top with distinct visual badges and calculated reasons.
2. **What should I work on next?** — Answered by **All Jobs**, which sorts deliverables by default in strict priority order (`URGENT → HIGH → NORMAL → LOW`) and nearest deadline first, with relative deadline badges (`Xd overdue`, `Due today`, `Due tomorrow`).
3. **How is work progressing across clients?** — Answered by **Client Progress**, which computes live completion percentages, done/remaining counts, and overdue/blocked indicators for all 5 clients.

---

## Design Decisions

### 1. What did you remove?
- **Static placeholder sidebar links (`Shoots`, `Post`, `Deliveries`, `Admin`, `Hiring`):** These links had no routes or backing views and competed for horizontal space on smaller screens. Removing them eliminated dead navigation and freed up full width for scannable data.
- **Unstyled flat row presentation:** Removed the uniform, low-contrast table styling where `urgent`, `blocked`, and `overdue` items looked nearly identical to `low`-priority or `done` items.
- **Editorial serif/parchment styling:** Replaced the low-contrast parchment palette and serif headings with a high-clarity SaaS design system (`Inter` + `JetBrains Mono` with `tabular-nums`) optimized for rapid scanning.

### 2. What did you group?
- **Overdue and Blocked deliverables into `Needs Attention`:** Instead of forcing the user to scan 50 rows to find late or stalled work, all overdue and blocked items are grouped into a dedicated triage section with `All`, `Overdue`, and `Blocked` filter tabs. Overdue (`due < today` and not `done`) and Blocked (`status === "blocked"`) remain visually distinct—a blocked job is never mislabeled as overdue unless its deadline has also passed.
- **Client + Brand into a single stacked column:** Grouping `Client` and `Brand` into one cell in the desktop table reduces horizontal column count and keeps related context together, improving readability on 1024px–1440px screens.
- **Search, Status, Priority, Client, and Sort controls:** Grouped all list controls into one unified toolbar above `All Jobs`, paired with removable active-filter chips and a live result counter.

### 3. What did you move?
- **Navigation from a fixed left sidebar to a sticky top bar:** Moving navigation to a compact sticky header (`60px`) maximizes horizontal table space on desktop and adapts cleanly to mobile without a drawer obscuring content.
- **Client links into interactive `Client Progress` cards:** Instead of plain text links in a sidebar, clients are now visual progress cards above the main table. Clicking any client card filters `All Jobs` to that client and scrolls to the list.
- **Urgent and deadline-critical jobs to the top of `All Jobs`:** Reordered the default table sort from raw JSON file order to deterministic `URGENT → HIGH → NORMAL → LOW`, breaking ties by nearest due date first.

---

## Architecture & Technology

- **Stack:** Vanilla HTML5 (`index.html`), CSS3 (`styles.css` with CSS custom properties for design tokens), and modular ES6+ JavaScript (`app.js`). Zero runtime dependencies or build step required.
- **Data Sources:**
  - `data/work-items.json`: Reference date (`today: "2026-11-20"`) and 50 `items`.
  - `data/people-and-clients.json`: Resolves owner initials (`RM`, `PS`, `JT`, `SD`, `MK`, `NV`, `AK`) to full names and roles, and maps clients to brands.
- **Key Features:**
  - **Dynamic KPI Cards:** Live counts for Total, Overdue, Blocked, and Completed jobs; clicking a card quick-filters `All Jobs`.
  - **Deadline Intelligence:** Uses `today` (`2026-11-20`) from `work-items.json` to classify `Overdue`, `Due today`, `Due tomorrow`, `Upcoming`, and `Completed` (completed jobs are never marked overdue).
  - **Deterministic Priority & Deadline Sorting:** Default `URGENT → HIGH → NORMAL → LOW` (then earliest deadline, then numeric ID), plus `Lowest priority first`, `Nearest deadline first`, `Farthest deadline first`, and `Oldest jobs first`.
  - **Live Search & Multi-Filter:** Searches across ID, title, client, brand, job type, owner initials, and resolved owner full names (`/` or `Ctrl/Cmd + K` shortcut). Supports combined Status, Priority, and Client filters, active filter chips, and a dedicated no-results state.
  - **Three Dataset Modes:** `Normal (50)`, `Empty (0)` with a dedicated empty-workspace screen, and `Overloaded (250)` derived deterministically (5x) with unique IDs (`WRD-101`–`WRD-350`) and without mutating source data.
  - **Light & Dark Themes:** Intentional palettes for both modes, persisted in `localStorage` and respecting `prefers-color-scheme` on first visit.
  - **Responsive Layout & Motion:** Desktop table switches to mobile job cards below `860px` with zero horizontal overflow; `IntersectionObserver` section reveals and `prefers-reduced-motion` support.

---

## Run Locally

No install needed. From the repository root:

```bash
python -m http.server 8000
# or: npx serve .
```

Then open `http://localhost:8000`. (Opening `index.html` directly via `file://` is blocked by browser `fetch` security policies.)

### Testing States & Features
- **Normal / Empty / Overloaded:** Use the **Dataset Mode** segmented control in the page header (`Normal 50`, `Empty 0`, `Overloaded 250`).
- **Theme:** Click the sun/moon button in the top-right navigation bar; reload to verify `localStorage` persistence.
- **Search & Filters:** Press `/` to focus search, test full owner names (e.g., `Riya`), combine Status/Priority/Client dropdowns, and test a non-matching query to verify the `No matching jobs found` state.

---

## Known Limitations

- **Client-side only:** Changes/filters are in-memory; there is no backend persistence for editing job statuses or creating new jobs.
- **Oldest jobs sort:** Because `work-items.json` does not include a `createdAt` timestamp, the `Oldest jobs first` sort option orders by numeric job ID (`WRD-101` ascending).

---

## AI Tool Usage

AI assistance (Gemini via Antigravity) was used to analyze the starter codebase and JSON schemas, design the CSS token system and responsive layout, implement the JavaScript data engine (`app.js`), write automated Node.js verification tests, and draft documentation. All generated code, calculations, and documentation were reviewed and verified against the actual JSON dataset.
