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
- **English / Tamil interface**: Switch languages from the dashboard header. The built-in UI dictionary keeps the choice in browser local storage and applies it across pages without translating labour/land names, descriptions, or stored values.
- **Multi-owner estate platform**: Owners manage separate estate data and create mobile-login manager/user accounts with configurable module and action permissions. PostgreSQL RLS enforces tenant isolation; activity logs identify actors.
- **Personal administration**: Labourers are records only; they do not have application login accounts.

## Setup Instructions

### 1. Configure Supabase Database
1. Create a Supabase project at https://supabase.com.
2. Apply migrations `001` through `009` in numeric order (or use the existing all-in-one schema followed by migrations `004` through `009`). Migration `009_multi_owner_estates.sql` adds owner relationships, RLS policies, activity logs, and tenant-scoped screenshot access without deleting historical records. It expects exactly one legacy `admin` profile and unambiguous legacy manager mobile numbers; it stops if ownership cannot be mapped safely. Back up the project and resolve any preflight error before retrying. Do not manually assign old records to an owner without verifying the estate mapping.
3. Verify Authentication -> Providers -> Email is enabled.

### 2. Configure Environment Variables
Copy `.env.example` to `.env` and fill in your public Supabase URL and Anon Key:
```env
VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
```
> Never expose `service_role` keys in frontend code.

### 3. Deploy Supabase Edge Functions
Deploy `register-owner`, `login-with-mobile`, and `manage-member`. The functions use the project URL/anon key and service-role key from the Edge Function environment; never put the service-role key in `VITE_*` variables or client code. Set the server-only `OWNER_REGISTRATION_ALLOWLIST` Edge Function secret to the comma-separated owner email addresses approved by the platform operator; registration requests for other addresses are rejected. Configure the Supabase Auth Site URL and redirect allowlist to include the deployed app's `/reset-password` route.

Owners register by email and receive an invitation to set their password. They create Manager and User accounts from **Team Management**; staff cannot register themselves. Staff sign in with their assigned mobile number and password. Owner email password recovery uses Supabase Auth; staff password resets are initiated by their owner.

Permission note: granting **Reports → View** enables read access to estate records required for report/export generation. **Payments → View** enables read access to labourers, attendance, and advances required by the salary ledger. Write operations remain separately permissioned.

### 4. Run Locally
```bash
npm install
npm run dev
```

### 5. Run Tests & Production Build
```bash
npm test
npm run build
```

### 6. Deploy to Cloudflare Pages or Workers
- Build command: `npm run build`
- Build output directory: `dist`
- Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Cloudflare environment variables.
- `wrangler.toml` configures Single Page Application routing. Do not add a catch-all `public/_redirects` rewrite; it conflicts with the Workers Assets SPA fallback.
