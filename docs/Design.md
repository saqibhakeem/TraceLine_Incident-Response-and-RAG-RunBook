# Design Specification - TraceLine (Web & Mobile)

## 1. Design Philosophy & Inspiration
TraceLine uses a crisp, light-first SaaS operational console modeled after **Linear Light**, **Stripe Dashboard**, and **Vercel**.
- **Clarity Over Decoration:** Crisp `1px` borders, subtle surface elevation, high-contrast ink typography, and restrained semantic status indicators.
- **No Generic AI-Slop:** No dark navy/cyan glowing borders, no heavy gradients, no floating glassmorphism blobs, and no marketing walkthroughs inside operational views.
- **No Emojis & No Em Dashes:** Use crisp `16px` or `18px` Lucide stroke icons (`strokeWidth={1.75}`) exclusively.

## 2. Color System & Surfaces
- Colors are tokens in `web/src/index.css`, used through Tailwind names (`bg-surface`, `text-ink-soft`, `border-line`). Never write a hex value in a component, or dark mode breaks.
- **Light** is the default palette: canvas `#F8FAFC`, surface `#FFFFFF`, ink `#0F172A`, action `#18181B`, link `#2563EB`.
- **Dark** uses neutral greys with no blue tint or glow, because on-call work happens at night. It follows the system setting until the person chooses. `web/public/theme.js` sets it before the first paint.
- Dark code blocks (`bg-term`) are only for logs and commands, in both themes.
- Red, amber and green mean severity and time against the target. They are never decoration.

## 3. Typography & Spacing
- `Inter` and `JetBrains Mono`, both served by the app. Body text is 14 to 15px, and nothing is smaller than 12px.
- Mono is for logs, commands and invite codes. Ligatures are off, so `!=` is shown exactly as it must be typed.
- Pages use `.page`, `.page-title` and `.section-title`. Separate content with space and thin lines before reaching for a card.

## 4. Web Application
1. **Navigation:** War Room, Incidents, Runbooks. Search (`Ctrl + K`), light or dark, and the team panel sit on the right. Two rows on a phone.
2. **War Room (`/war-room`):** one large log field, with open incidents and their remaining time beside it. A running triage continues while the person visits other pages.
3. **Incident (`/incidents/:id`):** the SLA clock leads, because time left is the number that matters. Then the probable cause, the steps and the timeline. Every citation opens the runbook at the cited section. Finished steps are saved as timeline notes (`Step 1 done: ...`), so the team sees them and the post-mortem form can use them.
4. **Incidents (`/incidents`):** search, status and time to fix. The filter is kept in the address.
5. **Runbooks (`/knowledge`):** grouped by service. Services without a runbook come first, so a gap is seen before an outage.
6. **Sign-in (`/login`):** the form beside a real recorded answer from the test run.
- Dialogs use `Dialog.tsx`, short confirmations use a toast, and errors stay next to the thing that failed.
- A command that may change a system carries a warning. No command is ever labelled safe.

## 5. Flutter Mobile App (`mobile/`)
- **Theme:** the same tokens as the web app, in `Palette` (`lib/theme/app_theme.dart`), read with `context.colors`. Never write a hex value in a screen, or dark mode breaks. Light, dark, or the phone's own setting is chosen in the Team tab.
- **Tabs:** Incidents, Triage, Runbooks, Team. Incidents comes first, because a phone is mostly opened after an alert.
- **Incident:** same order as the web page: SLA clock, resolve, probable cause, steps, timeline. A citation opens the runbook at the cited section. The field for updates stays at the bottom.
- **Triage:** shows the real stages from the server and keeps running while other tabs are open.
- **Runbooks:** read only. Uploading and deleting is done in the web app.
- Finished steps use the same timeline notes as the web app, so progress is shared between the two.
- Buttons are at least 48px high, and body text is 15px.
