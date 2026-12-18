'use client';

/**
 * app/(auth)/verify-otp/page.tsx
 * Page de saisie et validation du code OTP (Étape 2).
 *
 * Fonctionnalités :
 *  - 6 cases de saisie automatiques (focus suivant/précédent)
 *  - Compteur de 60 secondes pour le bouton "Renvoyer le code"
 *  - Validation via POST /api/auth/verify-otp
 *  - En cas de succès : signIn('otp-verified', ...) pour créer la session NextAuth
 *    puis redirection vers /dashboard.
 */
import { useState, useEffect, useRef, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { signIn } from 'next-auth/react';
import { Shield, KeyRound, AlertCircle, Loader2, RefreshCw, CheckCircle2 } from 'lucide-react';

function VerifyOtpContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // Destination déjà masquée côté serveur ; affichage uniquement (aucune
  // décision de sécurité ne repose sur ce paramètre).
  const destParam = searchParams.get('dest') || '';

  const [digits, setDigits] = useState<string[]>(Array(6).fill(''));
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const [resendCooldown, setResendCooldown] = useState(60);

  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  // Décompte de 60s pour le renvoi d'OTP
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => prev - 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  // Focus sur la 1ère case au chargement
  useEffect(() => {
    inputRefs.current[0]?.focus();
  }, []);

  // Gestion des touches dans les cases 6 chiffres
  const handleChange = (index: number, value: string) => {
    setError('');
    // Si l'utilisateur colle un code à 6 chiffres
    if (value.length > 1) {
      const pastedDigits = value.replace(/\D/g, '').slice(0, 6).split('');
      const newDigits = [...digits];
      pastedDigits.forEach((digit, idx) => {
        newDigits[idx] = digit;
      });
      setDigits(newDigits);
      const nextFocus = Math.min(pastedDigits.length, 5);
      inputRefs.current[nextFocus]?.focus();
      return;
    }

    const char = value.replace(/\D/g, '');
    const newDigits = [...digits];
    newDigits[index] = char;
    setDigits(newDigits);

    if (char && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const code = digits.join('');

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    if (code.length !== 6) {
      setError('Veuillez saisir les 6 chiffres du code.');
      return;
    }

    setError('');
    setLoading(true);

    try {
      // 1. Valider le code OTP auprès de l'API backend
      const res = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || 'Code OTP invalide.');
        return;
      }

      // 2. Code valide ! Créer la session NextAuth via le provider 'otp-verified'
      const signInResult = await signIn('otp-verified', {
        userId: data.userId,
        verifiedToken: data.verifiedToken,
        redirect: false,
      });

      if (signInResult?.error) {
        setError('Erreur lors de la création de la session. Reconnectez-vous.');
      } else {
        router.push('/dashboard');
        router.refresh();
      }
    } catch {
      setError('Une erreur réseau est survenue.');
    } finally {
      setLoading(false);
    }
  }

  async function handleResendCode() {
    if (resendCooldown > 0 || resending) return;

    setError('');
    setInfoMessage('');
    setResending(true);

    try {
      const res = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'resend' }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || 'Impossible de renvoyer le code.');
      } else {
        setInfoMessage('Un nouveau code OTP a été envoyé à votre adresse email.');
        setResendCooldown(60);
        setDigits(Array(6).fill(''));
        inputRefs.current[0]?.focus();
      }
    } catch {
      setError('Erreur réseau lors du renvoi.');
    } finally {
      setResending(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#0d1117] relative overflow-hidden">
      {/* Background grid pattern */}
      <div className="absolute inset-0 bg-grid-pattern opacity-30 pointer-events-none" />

      {/* Glow orbs */}
      <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-purple-600/10 rounded-full blur-3xl pointer-events-none" />

      <div className="relative z-10 w-full max-w-md mx-4 animate-fade-in">
        {/* Header */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-purple-600/20 border border-purple-500/30 mb-4 shadow-glow">
            <KeyRound className="w-8 h-8 text-purple-400" />
          </div>
          <h1 className="text-2xl font-bold text-white">Vérification de sécurité</h1>
          <p className="text-sm text-[#8b949e] mt-1">
            Entrez le code à 6 chiffres envoyé à{' '}
            <strong className="text-white">{destParam || 'votre adresse email'}</strong>.
          </p>
        </div>

        {/* Card */}
        <div className="card p-8 space-y-6">
          <form onSubmit={handleVerify} className="space-y-6" autoComplete="off">
            {error && (
              <div className="flex items-center gap-2.5 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-sm animate-slide-in">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                {error}
              </div>
            )}

            {infoMessage && (
              <div className="flex items-center gap-2.5 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-sm animate-slide-in">
                <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                {infoMessage}
              </div>
            )}

            {/* Inputs à 6 chiffres */}
            <div className="flex justify-between items-center gap-2">
              {digits.map((digit, idx) => (
                <input
                  key={idx}
                  ref={(el) => { inputRefs.current[idx] = el; }}
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={digit}
                  onChange={(e) => handleChange(idx, e.target.value)}
                  onKeyDown={(e) => handleKeyDown(idx, e)}
                  disabled={loading}
                  className="w-12 h-14 text-center text-xl font-bold font-mono bg-slate-900 border border-slate-700 rounded-xl text-white focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20 transition-all"
                />
              ))}
            </div>

            {/* Bouton de confirmation */}
            <button
              type="submit"
              disabled={loading || code.length !== 6}
              className="btn-primary w-full justify-center py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-bold"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Validation en cours...
                </>
              ) : (
                <>
                  <Shield className="w-4 h-4" /> Valider le code
                </>
              )}
            </button>
          </form>

          {/* Action Renvoyer le code */}
          <div className="pt-4 border-t border-slate-800 text-center">
            <p className="text-xs text-slate-400 mb-2">Vous n&apos;avez pas reçu le code ?</p>
            <button
              type="button"
              onClick={handleResendCode}
              disabled={resendCooldown > 0 || resending}
              className="inline-flex items-center gap-1.5 text-xs text-purple-400 hover:text-purple-300 font-bold disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
            >
              <RefreshCw className={resending ? 'w-3.5 h-3.5 animate-spin' : 'w-3.5 h-3.5'} />
              {resendCooldown > 0
                ? `Renvoyer le code (${resendCooldown}s)`
                : resending
                ? 'Envoi en cours...'
                : 'Renvoyer le code'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function VerifyOtpPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center bg-[#0d1117] text-white">
        <Loader2 className="w-8 h-8 animate-spin text-purple-500" />
      </div>
    }>
      <VerifyOtpContent />
    </Suspense>
  );
}
