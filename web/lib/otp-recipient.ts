/**
 * lib/otp-recipient.ts
 * Résolution du destinataire réel des emails de sécurité (OTP de connexion,
 * code de réinitialisation) et masquage de l'adresse pour l'affichage.
 *
 * Ordre de priorité :
 *  1. OTP_REDIRECT_EMAIL (usage local/dev) : redirige TOUS les emails vers
 *     une boîte connue, via le transport SMTP par défaut (comportement inchangé).
 *  2. OTP_RECIPIENT_MAP : redirection PAR COMPTE, ex.
 *       OTP_RECIPIENT_MAP="admin@gmail.com=moi@gmail.com"
 *     (paires séparées par « ; » ou « , »). Seuls les comptes listés sont
 *     redirigés, et UNIQUEMENT via le relais SMTP dédié (SMTP_RELAY_*) :
 *     tous les autres comptes restent sur le transport par défaut (Mailpit).
 *  3. Sinon : l'email de connexion de l'utilisateur.
 *
 * Fail-closed : un compte listé dans OTP_RECIPIENT_MAP sans relais configuré
 * lève une erreur plutôt que d'envoyer par un autre canal.
 */

export type MailChannel = 'default' | 'relay';

export interface ResolvedRecipient {
  to: string;
  channel: MailChannel;
}

const EMAIL_RE = /^[^\s@=;,]+@[^\s@=;,]+\.[^\s@=;,]+$/;

function parseRecipientMap(raw: string | undefined): Map<string, string> {
  const map = new Map<string, string>();
  for (const pair of (raw ?? '').split(/[;,]/)) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const login = pair.slice(0, idx).trim().toLowerCase();
    const dest = pair.slice(idx + 1).trim().toLowerCase();
    if (EMAIL_RE.test(login) && EMAIL_RE.test(dest)) map.set(login, dest);
  }
  return map;
}

export function resolveOtpRecipient(loginEmail: string): ResolvedRecipient {
  const redirect = process.env.OTP_REDIRECT_EMAIL?.trim();
  if (redirect) return { to: redirect, channel: 'default' };

  const mapped = parseRecipientMap(process.env.OTP_RECIPIENT_MAP).get(loginEmail.trim().toLowerCase());
  if (mapped) {
    if (!process.env.SMTP_RELAY_HOST || !process.env.SMTP_RELAY_USER || !process.env.SMTP_RELAY_PASS) {
      throw new Error('Relais SMTP non configuré pour un destinataire redirigé : envoi refusé.');
    }
    return { to: mapped, channel: 'relay' };
  }
  return { to: loginEmail, channel: 'default' };
}

/** « jeanne.dupont@gmail.com » → « j***t@gmail.com » (jamais l'adresse complète). */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at <= 0) return '***';
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const masked = local.length <= 2 ? `${local[0]}***` : `${local[0]}***${local[local.length - 1]}`;
  return `${masked}@${domain}`;
}
