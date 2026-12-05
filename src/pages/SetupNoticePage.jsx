import { t as translateUI } from '../utils/i18n';
import { Database, Sprout, KeyRound, FileCode2 } from 'lucide-react';

export default function SetupNoticePage() {
  return (
    <div className="auth-page">
      <div className="auth-card" style={{ maxWidth: 600 }}>
        <div className="auth-header">
          <div className="auth-logo">
            <Sprout size={28} />
          </div>
          <h1>{translateUI("Connect Your Supabase Backend")}</h1>
          <p>{translateUI("Configure your Supabase project environment variables to activate authentication, PostgreSQL storage, and real-time dashboard reporting.")}</p>
        </div>

        <div className="alert alert-warning">
          <KeyRound size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>{translateUI("Missing Supabase Credentials:")}</strong>{translateUI(" Set")}{' '}
            <code>{translateUI("VITE_SUPABASE_URL")}</code>{translateUI(" and ")}<code>{translateUI("VITE_SUPABASE_ANON_KEY")}</code>{translateUI(" in a")}{' '}
            <code>{translateUI(".env")}</code>{translateUI("file at the project root (or in Cloudflare Pages environment variables). Never expose your")}<code>{translateUI("service_role")}</code>{translateUI("key in the frontend.")}</div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 13.5 }}>
          <div className="card" style={{ padding: 14 }}>
            <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <Database size={16} color="var(--green-700)" />{translateUI("Step 1: Run the Database Schema Migration")}</div>
            <p style={{ margin: 0, color: 'var(--text-secondary)' }}>{translateUI("Open your Supabase project")}<strong>{translateUI("SQL Editor")}</strong>{translateUI(" and execute")}{' '}
              <code>{translateUI("supabase/schema_all_in_one.sql")}</code>{translateUI(" (or apply the 3 files in")}{' '}
              <code>{translateUI("supabase/migrations/")}</code>{translateUI("). This creates all 6 tables, triggers, RLS policies, and default cardamom work categories.")}</p>
          </div>

          <div className="card" style={{ padding: 14 }}>
            <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <FileCode2 size={16} color="var(--green-700)" />{translateUI("Step 2: Create")}<code>{translateUI(".env")}</code>{translateUI("& Restart Dev Server")}</div>
            <pre
              style={{
                margin: 0,
                padding: 10,
                background: 'var(--bg-muted)',
                borderRadius: 6,
                border: '1px solid var(--border-color)',
                overflowX: 'auto',
                fontSize: 12,
              }}
            >
{`VITE_SUPABASE_URL=https://your-project-id.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key`}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
