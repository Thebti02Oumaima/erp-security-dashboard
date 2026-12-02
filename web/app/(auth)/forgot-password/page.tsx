'use client';

/**
 * app/(auth)/forgot-password/page.tsx
 * Page de réinitialisation de mot de passe en 2 étapes :
 *  Étape 1 : Saisie de l'adresse email
 *  Étape 2 : Saisie du code OTP 6 chiffres + nouveau mot de passe
 */
import { useState } from 'react';
import Link from 'next/link';
import { Shield, Mail, KeyRound, Lock, ArrowLeft, CheckCircle2, AlertCircle, Loader2, Eye, EyeOff } from 'lucide-react';

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<1 | 2>(1);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Étape 1 : Demande d'envoi du code
  async function handleRequestCode(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!email.trim()) {
      setError('Veuillez entrer votre adresse email.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || 'Erreur lors de la demande.');
      } else {
        setSuccessMsg(data.message || 'Un code de réinitialisation vous a été envoyé.');
        setStep(2);
      }
    } catch {
      setError('Une erreur réseau est survenue.');
    } finally {
      setLoading(false);
    }
  }

  // Étape 2 : Réinitialisation du mot de passe
  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    if (!code.trim() || code.trim().length !== 6) {
      setError('Le code doit contenir 6 chiffres.');
      return;
    }

    if (!newPassword || newPassword.length < 6) {
      setError('Le mot de passe doit contenir au moins 6 caractères.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Les mots de passe ne correspondent pas.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          code: code.trim(),
          newPassword,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || 'Impossible de réinitialiser le mot de passe.');
      } else {
        setSuccessMsg(data.message || 'Mot de passe modifié avec succès !');
        // Vider les champs sensibles
        setCode('');
        setNewPassword('');
        setConfirmPassword('');
      }
    } catch {
      setError('Une erreur réseau est survenue.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#0d1117] relative overflow-hidden">
      {/* Background grid pattern */}
      <div className="absolute inset-0 bg-grid-pattern opacity-30 pointer-events-none" />

      {/* Glow orbs */}
      <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-purple-600/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />

      <div className="relative z-10 w-full max-w-md mx-4 animate-fade-in">
        {/* Logo */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-purple-600/20 border border-purple-500/30 mb-4 shadow-glow">
            <KeyRound className="w-8 h-8 text-purple-400" />
          </div>
          <h1 className="text-2xl font-bold text-white">Sécu-ERP</h1>
          <p className="text-sm text-[#8b949e] mt-1">Réinitialisation de mot de passe</p>
        </div>

        {/* Card */}
        <div className="card p-8">
          {error && (
            <div className="flex items-center gap-2.5 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-sm mb-5 animate-slide-in">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              {error}
            </div>
          )}

          {successMsg && (
            <div className="flex items-center gap-2.5 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-sm mb-5 animate-slide-in">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
              {successMsg}
            </div>
          )}

          {step === 1 ? (
            /* ── ÉTAPE 1 : Demander l'email ── */
            <form onSubmit={handleRequestCode} className="space-y-5" autoComplete="off">
              <p className="text-xs text-[#8b949e] leading-relaxed">
                Entrez votre adresse email ci-dessous. Nous vous enverrons un code de réinitialisation à 6 chiffres.
              </p>

              <div className="space-y-1.5">
                <label htmlFor="reset-email" className="block text-sm font-medium text-[#8b949e]">
                  Adresse email
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#484f58]" />
                  <input
                    id="reset-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="votre.email@gmail.com"
                    className="input pl-10"
                    required
                    disabled={loading}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || !email.trim()}
                className="btn-primary w-full justify-center py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-bold"
              >
                {loading ? (
                  <><Loader2 className="w-4 h-4 animate-spin" /> Envoi du code...</>
                ) : (
                  <><KeyRound className="w-4 h-4" /> Envoyer le code</>
                )}
              </button>
            </form>
          ) : (
            /* ── ÉTAPE 2 : Saisir le code et le nouveau mot de passe ── */
            <form onSubmit={handleResetPassword} className="space-y-4" autoComplete="off">
              {/* Code OTP */}
              <div className="space-y-1.5">
                <label htmlFor="reset-code" className="block text-sm font-medium text-[#8b949e]">
                  Code à 6 chiffres
                </label>
                <div className="relative">
                  <KeyRound className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#484f58]" />
                  <input
                    id="reset-code"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="123456"
                    className="input pl-10 tracking-widest font-mono text-lg"
                    required
                    disabled={loading}
                  />
                </div>
              </div>

              {/* Nouveau mot de passe */}
              <div className="space-y-1.5">
                <label htmlFor="new-password" className="block text-sm font-medium text-[#8b949e]">
                  Nouveau mot de passe
                </label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#484f58]" />
                  <input
                    id="new-password"
                    type={showPwd ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="••••••••"
                    className="input pl-10 pr-10"
                    required
                    disabled={loading}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd(!showPwd)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#484f58] hover:text-[#8b949e]"
                  >
                    {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Confirmation mot de passe */}
              <div className="space-y-1.5">
                <label htmlFor="confirm-password" className="block text-sm font-medium text-[#8b949e]">
                  Confirmer le mot de passe
                </label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#484f58]" />
                  <input
                    id="confirm-password"
                    type={showPwd ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className="input pl-10"
                    required
                    disabled={loading}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || code.length !== 6 || !newPassword || !confirmPassword}
                className="btn-primary w-full justify-center py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-bold mt-2"
              >
                {loading ? (
                  <><Loader2 className="w-4 h-4 animate-spin" /> Modification...</>
                ) : (
                  <><Shield className="w-4 h-4" /> Réinitialiser le mot de passe</>
                )}
              </button>

              <button
                type="button"
                onClick={() => setStep(1)}
                className="w-full text-center text-xs text-[#8b949e] hover:text-white pt-2"
              >
                Renvoyer un code à {email}
              </button>
            </form>
          )}

          {/* Lien retour au Login */}
          <div className="pt-6 border-t border-[#21262d] mt-6 text-center">
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 text-xs text-blue-400 hover:text-blue-300 font-medium transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Retour à la page de connexion
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
