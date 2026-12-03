# Cardamom Labour Management System

A responsive web application built with **React + Vite**, **Vanilla CSS**, **Supabase PostgreSQL + Auth**, **Lucide React**, and **PDF/Excel exports** to manage labourers, daily attendance, work categories, Sunday–Saturday weekly payroll reports, salary payments, and advances on a cardamom plantation.

## Features
- **Dashboard**: Live labour/land totals, today's attendance and expense, current-week expense, pending salary, land-wise weekly expenses, and recent activity.
- **Labour Management**: Add/edit labourer profiles with optional mobile, required Local/Hindi/Own Person type, and daily salary; search/filter by name and type, review category totals, and deactivate/reactivate labourers. Permanent deletion also removes linked attendance, salary-payment, and advance history.
- **Daily Attendance**: Multiple entries per date with manually typed labour and land names, optional profile linking, optional autocomplete, free-text work descriptions, editable saved salary snapshots, and Present/Absent/Half Day/Leave statuses.
- **Work Management**: Retained for existing installations; daily attendance work descriptions are free text and do not require a predefined category.
- **Weekly Reports (Sunday – Saturday)**: Historical week selector, daily attendance/work/land details, present/absent/half-day totals, earnings, advances, payments, remaining balance, and **PDF + Excel** export.
- **Individual Labour History**: Search/filter attendance, payment, and advance records by a manually entered name; registered profiles also retain their individual report pages.
- **Salary & Advance Management**: Track pending balances (`Earned - Advances - Paid`), record salary payouts (`GPay`, `Cash`) and advances (`Cash`, `UPI`, `Bank Transfer`), attach private screenshots to GPay salary payments, filter history, and export reports.
- **Land Management**: Maintain estate lands, link attendance/advances to optional registered land records, and review land-wise expenses.
- **Manual Attendance**: Record multiple entries per date using typed labour/land names, optional autocomplete suggestions, editable historical salary snapshots, and Present/Absent/Half Day/Leave statuses.
- **Reports**: Filter daily, weekly Sunday–Saturday, monthly, land-wise, and combined expense reports and export to PDF or Excel. Weekly salary payments include week dates and downloadable individual receipts.
- **Personal administration**: Labourers are records only; they do not have application login accounts.

## Setup Instructions

### 1. Configure Supabase Database
1. Create a Supabase project at https://supabase.com.
2. Open the **SQL Editor** in your Supabase dashboard and run `supabase/schema_all_in_one.sql`, then apply migrations `004_lands_manual_attendance.sql`, `005_labour_type.sql`, `006_preserve_land_history_on_delete.sql`, `007_salary_payment_details.sql`, and `008_salary_payment_screenshots.sql`. For a migration-based setup, run `001` -> `002` -> `003` -> `004` -> `005` -> `006` -> `007` -> `008` in order. These migrations extend the existing schema without dropping existing tables or records; existing labourers receive the initial type `Local` until edited. Deleting a land unlinks but preserves its attendance and advance history.
3. Verify Authentication -> Providers -> Email is enabled.

### 2. Configure Environment Variables
Copy `.env.example` to `.env` and fill in your public Supabase URL and Anon Key:
```env
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
```
> Never expose `service_role` keys in frontend code.

### 3. Run Locally
```bash
npm install
npm run dev
```

### 4. Run Tests & Production Build
```bash
npm test
npm run build
```

### 5. Deploy to Cloudflare Pages or Workers
- Build command: `npm run build`
- Build output directory: `dist`
- Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Cloudflare environment variables.
- `public/_redirects` and `wrangler.toml` are pre-configured for Single Page Application routing.
