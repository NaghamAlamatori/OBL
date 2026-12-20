# OLIVER BEAUTY LOUNGE — MASTER SPECIFICATION

## 1. Overview
An internal, single-operator salon management web application for **OLIVER BEAUTY LOUNGE**, designed to manage appointments, clients, staff, services, off-days, business reports, and salon settings.

- **Language & Direction:** 100% Arabic (`lang="ar"`), full structural RTL (`dir="rtl"`).
- **Operator Model:** Single manager/operator with no in-app authentication/login screens. Protected at the deployment/network boundary (documented in `DEPLOYMENT.md`).
- **Visual Direction:** Luxury, warm, minimal beauty lounge software based on the OLIVER Figma reference (`Eu0XFjbm6bJCAJ3K9qykNy`), upgraded for native RTL and full responsiveness across desktop, tablet, and mobile.

---

## 2. Brand Identity & Design Tokens

| Token | Name | Hex | Usage |
|---|---|---|---|
| `--color-champagne` | Champagne Beige | `#DBC7B6` | Subtle borders, secondary accents, active pills |
| `--color-ivory` | Warm Ivory | `#F7F1E8` | Global page background, warm surfaces |
| `--color-gold` | Metallic Gold | `#A77A43` | Important accents, highlights, icons |
| `--color-bronze` | Deep Bronze | `#76502d` | Primary actions, active states, hover accents |
| `--color-espresso` | Dark Espresso | `#76502d` | Primary readable text & headings |
| `--color-taupe` | Soft Taupe | `#8A7661` | Secondary labels, muted metadata, placeholders |
| `--color-offday` | Off-day Neutral | `#D8CFC3` | Staff off-day blocks & neutral badges |
| `--color-white` | White | `#FFFFFF` | Primary cards, dialogs, elevated panels |

- **Typography:** `Cairo` (primary) and `Tajawal` (secondary), with proper bidirectional (`dir="ltr"` / `unicode-bidi`) handling for phone numbers, emails, times, and mixed Latin/Arabic strings.
- **Logical CSS:** Use CSS logical properties (`ms-*`, `me-*`, `ps-*`, `pe-*`, `start-*`, `end-*`, `margin-inline-start`, etc.) everywhere instead of hardcoded left/right offsets.

---

## 3. Technology Stack
- **Frontend:** Pure React 19 SPA (Vite + React Router), TypeScript, Tailwind CSS v4, shadcn/ui-style accessible primitives, Lucide Icons.
- **Calendar:** FullCalendar Standard (`@fullcalendar/react`, `@fullcalendar/daygrid`, `@fullcalendar/timegrid`, `@fullcalendar/interaction`, `@fullcalendar/list`) with Arabic locale (`ar`) and `direction: "rtl"` (zero paid Scheduler plugins).
- **Database & Backend:** SQLite (`node:sqlite` in Node.js 24+, file-backed `data/oliver-beauty-lounge.db`) accessed exclusively via the standalone Node.js HTTP API (`server/index.ts`), with Server-Sent Events (SSE) + `BroadcastChannel` for real-time updates.

---

## 4. Application Pages (12 Core Views)
1. **Dashboard / Calendar (`/`)** — Default landing page with KPI summary cards, staff legend/filter, search, and FullCalendar (DayGrid Month, TimeGrid Week, TimeGrid Day, plus mobile-first Daily/Agenda view).
2. **Add Appointment (`/appointments/new`)** — Also supports switching to Off Day when opened from an empty calendar slot (`/appointments/new?date=...&time=...&mode=appointment|offday`).
3. **Edit Appointment (`/appointments/[id]/edit`)** — Full edit with historical price preservation and conflict re-validation.
4. **Appointment Details (`/appointments/[id]`)** — Full summary, service snapshots, hair length, future plan, status transitions (Completed, Cancelled, No-show), edit, and delete with confirmation.
5. **Add / Manage Off Day (`/off-days/new`, `/off-days/[id]/edit`)** — Single-day or multi-day staff leave with existing-appointment conflict detection and explicit manager resolution warnings.
6. **Clients Directory (`/clients`)** — Debounced live search (name, mobile, email), loading/empty/error states, responsive table/cards, quick add client.
7. **Client Profile (`/clients/[id]`)** — Personal info, notes, KPIs (total visits, total spend, last visit), upcoming appointments, historical appointments, inline edit, archive/restore.
8. **Staff Directory (`/staff`)** — Staff cards/table, configurable calendar color swatches, active/inactive status, add/edit modal or form.
9. **Staff Profile (`/staff/[id]`)** — Personal info, stats, upcoming appointments, appointment history, off-day history, color configuration, deactivation without deleting historical records.
10. **Services Directory (`/services`)** — Search, add, edit, archive, and reactivate services with default price and duration.
11. **Reports (`/reports`)** — Today / Week / Month / Custom range + staff filter, revenue from `completed` appointments only, discounts, status breakdown, top services, staff stats, new clients, CSV/Excel export.
12. **Settings (`/settings`)** — Lounge name, currency, timezone, working hours, default appointment duration, default calendar view, slot intervals, and staff calendar colors.

---

## 5. Responsive Breakpoints
- **Desktop (`>= 1024px`):** Fixed right-hand navigation sidebar + main content on the left, weekly default calendar, visible staff legend, full multi-column forms and tables. Test viewports: `1440×900`, `1280×800`, `1024×768`.
- **Tablet (`768px – 1023px`):** Collapsible/compact right drawer sidebar, adaptive two-column forms, compact calendar controls. Test viewport: `768×1024`.
- **Mobile (`< 768px`):** Top brand header with compact drawer + bottom navigation bar, mobile-first Daily/Agenda calendar with prominent "+ موعد جديد" action, single-column full-width forms, card lists instead of wide tables, minimum 44px touch targets, zero horizontal overflow. Test viewports: `390×844`, `375×812`, `360×800`.

---

## 6. Development Phases
- **Phase 0:** Foundation (Project setup, docs, Tailwind tokens, RTL, Cairo/Tajawal fonts, responsive shell, navigation, Supabase client scaffolding, GitHub).
- **Phase 1:** Database (SQLite schema, constraints, indexes, triggers, server-side repositories, CRUD verification).
- **Phase 2:** Calendar (FullCalendar RTL, Arabic locale, Day/Week/Month, staff colors, off days, filters, mobile view, slot click routing).
- **Phase 3:** Appointments (Form, debounced client autocomplete, inline new client, multi-service snapshots, pricing/discounts, conflict prevention, details/edit/status).
- **Phase 4:** Off Days (Single/multi-day leave, edit/delete, calendar rendering, existing-appointment conflict detection).
- **Phase 5:** Clients (Directory, search, profiles, appointment history, archiving).
- **Phase 6:** Staff (Directory, profiles, color picker, deactivation, stats).
- **Phase 7:** Services (Directory, add/edit, archive/reactivate, snapshot preservation).
- **Phase 8:** Reports (Analytics, filters, CSV/Excel export).
- **Phase 9:** Settings (Lounge config, currency, timezone, working hours, intervals, colors).
- **Phase 10:** Responsive & RTL Audit (All viewports verified).
- **Phase 11:** Testing & Deployment (E2E functional & security verification, hosting selection, backup docs).
