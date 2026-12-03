import { Database, Sprout, KeyRound, FileCode2 } from 'lucide-react';

export default function SetupNoticePage() {
  return (
    <div className="auth-page">
      <div className="auth-card" style={{ maxWidth: 600 }}>
        <div className="auth-header">
          <div className="auth-logo">
            <Sprout size={28} />
          </div>
          <h1>Connect Your Supabase Backend</h1>
          <p>
            Configure your Supabase project environment variables to activate authentication,
            PostgreSQL storage, and real-time dashboard reporting.
          </p>
        </div>

        <div className="alert alert-warning">
          <KeyRound size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Missing Supabase Credentials:</strong> Set{' '}
            <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> in a{' '}
            <code>.env</code> file at the project root (or in Cloudflare Pages environment
            variables). Never expose your <code>service_role</code> key in the frontend.
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, fontSize: 13.5 }}>
          <div className="card" style={{ padding: 14 }}>
            <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <Database size={16} color="var(--green-700)" />
              Step 1: Run the Database Schema Migration
            </div>
            <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
              Open your Supabase project <strong>SQL Editor</strong> and execute{' '}
              <code>supabase/schema_all_in_one.sql</code> (or apply the 3 files in{' '}
              <code>supabase/migrations/</code>). This creates all 6 tables, triggers, RLS
              policies, and default cardamom work categories.
            </p>
          </div>

          <div className="card" style={{ padding: 14 }}>
            <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <FileCode2 size={16} color="var(--green-700)" />
              Step 2: Create <code>.env</code> &amp; Restart Dev Server
            </div>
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
