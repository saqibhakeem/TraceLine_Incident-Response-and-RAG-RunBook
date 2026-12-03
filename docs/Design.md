# Design Specification - TraceLine (Web & Mobile)

## 1. Design Philosophy & Inspiration
TraceLine uses a crisp, daylight-first Light Mode SaaS operational console modeled after **Linear Light**, **Stripe Dashboard**, and **Vercel**.
- **Clarity Over Decoration:** Crisp `1px` borders, subtle surface elevation, high-contrast ink typography, and restrained semantic status indicators.
- **No Generic AI-Slop:** No dark navy/cyan glowing borders, no heavy gradients, no floating glassmorphism blobs, and no marketing walkthroughs inside operational views.
- **No Emojis & No Em Dashes:** Use crisp `16px` or `18px` Lucide stroke icons (`strokeWidth={1.75}`) exclusively.

## 2. Color System & Surfaces (Light-First Operational Console)
- **App Canvas Background:** `#F8FAFC` (crisp off-white slate)
- **Primary Card / Panel Surface:** `#FFFFFF` with `1px solid #E2E8F0` border and subtle shadow (`0 1px 2px rgba(15, 23, 42, 0.04)`)
- **Muted Secondary Surface (table headers, subtle pills, inactive tabs):** `#F1F5F9`
- **Primary Text:** `#0F172A` (deep ink slate)
- **Secondary Text:** `#475569` (readable slate gray)
- **Muted Metadata Text:** `#64748B`
- **Primary Brand / Action Button:** `#18181B` (rich obsidian black, hover `#27272A`) with `#FFFFFF` text
- **Interactive Link / Focus / Citation Accent:** `#2563EB` (clean royal blue) used for active links, focus rings, and citation pills (`bg-blue-50 text-blue-700 border-blue-200`)
- **Terminal & Code Blocks ONLY:** `raw_log` input and CLI/SQL mitigation command blocks use a clean dark container (`#18181B` background, `#F8FAFC` monospace text, `#27272A` border) so code and stack traces stand out sharply against white cards.
- **Semantic Badges:**
  - `SEV-1`: `bg-red-50 text-red-700 border-red-200`
  - `SEV-2`: `bg-orange-50 text-orange-700 border-orange-200`
  - `SEV-3`: `bg-amber-50 text-amber-700 border-amber-200`
  - `SEV-4`: `bg-slate-100 text-slate-700 border-slate-200`
  - `RESOLVED / SLA PASS`: `bg-emerald-50 text-emerald-700 border-emerald-200`

## 3. Typography & Spacing
- **UI Sans:** `Inter` with tight headings (`tracking-tight`, `font-semibold`).
- **Monospace (`JetBrains Mono`):** Strictly for logs, commands, invite codes, and latency metrics (`42ms`).
- **Spacing:** Generous breathing room with `p-6` on cards, `gap-6` between grid panels, and `max-w-7xl mx-auto` centered layout.

## 4. Web Application Layout (4 Core Views)
1. **Top Navigation Bar (`56px`, `#FFFFFF`, `border-b border-slate-200`):**
   - Clean brand wordmark (`TraceLine`), active team pill with copyable invite code, clean underline or subtle pill tabs (`War Room`, `Knowledge Hub`, `Incidents`), subtle open-incident count badge, user email, and Sign Out button.
2. **Auth & Team Gate (`/login`):**
   - Centered `#FFFFFF` card (`400px` wide) on `#F8FAFC` background with crisp inputs (`border-slate-300 focus:border-slate-900 focus:ring-0`), solid `#18181B` primary button, and clean tabs for Sign In, Sign Up, Create Team, and Join Team.
3. **Incident War Room (`/war-room` - Default Landing View):**
   - 2-column desktop split (`40%` left / `60%` right) inside `max-w-7xl mx-auto` with `gap-6`:
   - **Left Column (`40%`):**
     - Clean white card for Log Intake: service dropdown, compact sample preset pills, dark terminal textarea (`#18181B`) for `raw_log`, and full-width `#18181B` `Run Agent Triage` button.
     - Clean white card below for `Agent Execution Trace` styled as a minimal vertical timeline (step dot, agent name, tool pill in `bg-slate-100 font-mono text-xs`, and `42ms` latency aligned right).
   - **Right Column (`60%`):**
     - Empty State: Quiet operational empty state with a minimal Lucide terminal/activity icon in a `bg-slate-100` circle, one concise line ("Paste a production error log on the left to run agent triage against your team's runbooks"), and 3 clickable sample log pills (`PostgreSQL Pool Exhaustion`, `Redis OOM Eviction`, `Stripe Webhook Timeout`).
     - Active Incident: Clean white incident summary card with severity badge, service pill, root-cause callout box (`bg-slate-50 border-l-4 border-slate-900`), numbered mitigation step cards with dark copyable command blocks and clean citation pills (`bg-blue-50 text-blue-700 border-blue-200`), followed by a clean timeline and resolution footer.
4. **Knowledge Hub (`/knowledge`) & Incidents Archive (`/incidents`):**
   - Clean white cards, crisp `divide-y divide-slate-200` tables with `hover:bg-slate-50` rows, clean modal/drawer overlays (`bg-slate-900/30 backdrop-blur-[1px]`), and readable Markdown rendering (`prose prose-slate`) for post-mortems.

## 5. Flutter Mobile Companion App (`mobile/`)
- **Theme:** Match the light-first `#F8FAFC` / `#FFFFFF` surface palette, `#18181B` primary actions, and `#2563EB` link accents (with `#18181B` code blocks).
- **3-Tab Bottom Navigation:**
  1. **Incidents:** Live list of `OPEN` and `RESOLVED` incidents with severity badges and live elapsed timer (`14m 22s`).
  2. **Quick Triage:** Mobile-optimized log input box so an engineer can paste an alert from Slack and immediately view cited runbook commands with tap-to-copy.
  3. **Workspace:** Displays current team name, invite code, and sign-out button.
- **Incident Detail Screen:** Displays cited remediation steps, chronological timeline notes, a bottom text bar to add a timeline update, and a `Mark Resolved` button.
