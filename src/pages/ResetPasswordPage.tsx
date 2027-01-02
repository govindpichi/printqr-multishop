import React, { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../supabase";

export default function ResetPassword() {
  const [checking, setChecking] = useState(true);
  const [recoverySession, setRecoverySession] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    let mounted = true;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' && session) {
        setRecoverySession(true);
        setChecking(false);
      }
    });

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      const query = new URLSearchParams(window.location.search);
      const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const isRecoveryLink =
        query.get('type') === 'recovery' ||
        hash.get('type') === 'recovery' ||
        query.has('code');
      if (data.session && isRecoveryLink) {
        setRecoverySession(true);
      }
      setChecking(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  async function updatePassword(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (password.length < 8) {
      setError('Your password must contain at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('The passwords do not match.');
      return;
    }
    setBusy(true);
    const { error: updErr } = await supabase.auth.updateUser({ password });
    if (updErr) setError(updErr.message);
    else setSuccess(true);
    setBusy(false);
  }

  if (checking) {
    return (
      <main className="narrow">
        <div className="panel">
          <p>Verifying your password reset link…</p>
        </div>
      </main>
    );
  }

  if (!recoverySession) {
    return (
      <main className="narrow">
        <div className="panel">
          <h2>Invalid or expired reset link</h2>
          <p className="muted">
            Please request a new password reset email from the admin login page.
          </p>
          <button className="btn primary full" onClick={() => navigate('/admin')}>
            Back to admin login
          </button>
        </div>
      </main>
    );
  }

  if (success) {
    return (
      <main className="narrow">
        <div className="panel success">
          <Check size={36} />
          <h2>Password updated!</h2>
          <p>You can now continue to your shop admin dashboard.</p>
          <button className="btn primary full" onClick={() => navigate('/admin')}>
            Continue to admin
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="narrow">
      <form className="panel form" onSubmit={updatePassword}>
        <div className="eyebrow">ACCOUNT SECURITY</div>
        <h1>Set a new password</h1>
        <p className="muted">Choose a new password for your PrintQR shop owner account.</p>
        <div className="field">
          <label>New password</label>
          <input
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 8 characters"
          />
        </div>
        <div className="field">
          <label>Confirm new password</label>
          <input
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Enter the password again"
          />
        </div>
        {error && <p className="message">{error}</p>}
        <button className="btn primary full" disabled={busy}>
          {busy ? 'Updating password…' : 'Update password'}
        </button>
      </form>
    </main>
  );
}
