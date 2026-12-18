/**
 * lib/mailer.ts
 * Envoi d'emails via Nodemailer (SMTP).
 *
 * Variables d'environnement (vrai SMTP, ou Mailpit en dev/test : SMTP_HOST=mailpit, SMTP_PORT=1025) :
 *   SMTP_HOST          — ex: smtp.gmail.com
 *   SMTP_PORT          — ex: 587
 *   SMTP_USER          — (optionnel) identifiant SMTP ; omis pour Mailpit
 *   SMTP_PASS          — (optionnel) mot de passe SMTP / App Password Google
 *   SMTP_FROM          — ex: "Sécu-ERP <votre-email@gmail.com>"
 *   OTP_REDIRECT_EMAIL — (Optionnel) Si renseigné, redirige TOUS les codes OTP
 *                        vers cet email connu (très pratique pour recevoir les codes
 *                        sur votre vrai email même avec admin@gmail.com).
 *
 * Redirection PAR COMPTE vers une vraie boîte (voir lib/otp-recipient.ts) :
 *   OTP_RECIPIENT_MAP  — ex: "admin@gmail.com=moi@gmail.com" ; seuls ces comptes
 *                        passent par le relais ci-dessous, les autres restent
 *                        sur le transport par défaut (Mailpit).
 *   SMTP_RELAY_HOST / SMTP_RELAY_PORT / SMTP_RELAY_USER / SMTP_RELAY_PASS
 *                      — relais SMTP authentifié (ex: compte Gmail expéditeur dédié
 *                        + mot de passe d'application). TLS obligatoire.
 *
 * Aucun code ni identifiant SMTP n'est jamais journalisé ; le code n'apparaît
 * pas non plus dans l'objet du message (visible dans les notifications).
 */
import nodemailer from 'nodemailer';
import { logger } from '@/lib/logger';
import { maskEmail, resolveOtpRecipient } from '@/lib/otp-recipient';

function createTransport() {
  const host = process.env.SMTP_HOST;
  if (!host) {
    // Échec explicite : le code n'est JAMAIS écrit dans les logs en repli.
    throw new Error('SMTP_HOST non configuré : envoi d\'email impossible.');
  }
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465, // TLS direct sur 465, STARTTLS sinon
    // Authentification uniquement si fournie : Mailpit (dev/test) n'en exige pas
    ...(user && pass ? { auth: { user, pass } } : {}),
  });
}

/** Relais authentifié réservé aux destinataires de OTP_RECIPIENT_MAP. */
function createRelayTransport() {
  const host = process.env.SMTP_RELAY_HOST;
  const user = process.env.SMTP_RELAY_USER;
  const pass = process.env.SMTP_RELAY_PASS;
  if (!host || !user || !pass) {
    throw new Error('Relais SMTP non configuré : envoi refusé.');
  }
  const port = Number(process.env.SMTP_RELAY_PORT || 587);
  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: port !== 465, // STARTTLS exigé : jamais d'identifiants en clair
    tls: { minVersion: 'TLSv1.2', rejectUnauthorized: true },
    auth: { user, pass },
  });
}

interface SecurityMail {
  kind: 'login' | 'password_reset';
  subject: string;
  text: string;
  html: string;
}

/** Choisit destinataire, transport et expéditeur, puis envoie. */
async function deliver(accountEmail: string, mail: SecurityMail): Promise<void> {
  const { to, channel } = resolveOtpRecipient(accountEmail);
  const transporter = channel === 'relay' ? createRelayTransport() : createTransport();
  const from = channel === 'relay'
    ? `Sécu-ERP <${process.env.SMTP_RELAY_USER}>`
    : process.env.SMTP_FROM ?? `Sécu-ERP <${process.env.SMTP_USER ?? 'no-reply@secu-erp.local'}>`;

  await transporter.sendMail({ from, to, subject: mail.subject, text: mail.text, html: mail.html });
  // Trace sans aucun secret : destinataire masqué et canal uniquement.
  logger.info('security_email_sent', { kind: mail.kind, recipient: maskEmail(to), channel });
}

/**
 * Envoie un email OTP de connexion à l'utilisateur.
 */
export async function sendOtpEmail(to: string, code: string): Promise<void> {
  await deliver(to, {
    kind: 'login',
    subject: '[Sécu-ERP] Votre code de vérification',
    text: [
      'Bonjour,',
      '',
      `Votre code de vérification Sécu-ERP est : ${code}`,
      '',
      'Ce code est valable 5 minutes et ne peut être utilisé qu\'une seule fois.',
      'Si vous n\'avez pas tenté de vous connecter, ignorez cet email.',
      '',
      '— L\'équipe Sécu-ERP',
    ].join('\n'),
    html: `
<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Code de vérification Sécu-ERP</title>
</head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:'Segoe UI',Helvetica,Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;padding:40px 16px;">
    <tr>
      <td align="center">
        <table width="480" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;">

          <!-- Header -->
          <tr>
            <td style="background:linear-gradient(135deg,#1e40af 0%,#3b82f6 100%);padding:28px 32px;text-align:center;">
              <div style="display:inline-block;background:rgba(255,255,255,0.15);border-radius:10px;padding:10px 14px;margin-bottom:12px;">
                <span style="font-size:28px;">🛡️</span>
              </div>
              <h1 style="margin:0;color:#ffffff;font-size:20px;font-weight:700;letter-spacing:-0.3px;">Sécu-ERP</h1>
              <p style="margin:4px 0 0;color:rgba(255,255,255,0.75);font-size:13px;">Tableau de bord de supervision sécurité</p>
            </td>
          </tr>

          <!-- Body -->
          <tr>
            <td style="padding:36px 32px;">
              <h2 style="margin:0 0 8px;font-size:17px;font-weight:600;color:#0f172a;">Code de vérification</h2>
              <p style="margin:0 0 24px;font-size:14px;color:#64748b;line-height:1.6;">
                Une tentative de connexion a été détectée sur le compte <strong>${to}</strong>.<br/>
                Entrez le code ci-dessous pour confirmer votre identité.
              </p>

              <!-- OTP Box -->
              <div style="background:#f1f5f9;border:2px solid #e2e8f0;border-radius:10px;padding:24px;text-align:center;margin-bottom:24px;">
                <p style="margin:0 0 4px;font-size:11px;font-weight:600;color:#94a3b8;text-transform:uppercase;letter-spacing:1px;">Votre code</p>
                <span style="font-size:40px;font-weight:800;letter-spacing:10px;color:#1e40af;font-family:'Courier New',monospace;">${code}</span>
              </div>

              <p style="margin:0 0 8px;font-size:13px;color:#64748b;">
                ⏱️ <strong>Validité :</strong> 5 minutes — usage unique
              </p>
              <p style="margin:0;font-size:13px;color:#64748b;">
                🔒 Si vous n'avez pas demandé ce code, ignorez cet email et vérifiez la sécurité de votre compte.
              </p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:16px 32px 24px;border-top:1px solid #f1f5f9;">
              <p style="margin:0;font-size:11px;color:#94a3b8;text-align:center;">
                Sécu-ERP v1.0 — Authentification Sécurisée MFA<br/>
                Cet email a été généré automatiquement, ne pas y répondre.
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`,
  });
}

/**
 * Envoie un email de réinitialisation de mot de passe (avec code OTP).
 */
export async function sendPasswordResetEmail(to: string, code: string): Promise<void> {
  await deliver(to, {
    kind: 'password_reset',
    subject: '[Sécu-ERP] Réinitialisation de votre mot de passe',
    text: [
      'Bonjour,',
      '',
      `Votre code de réinitialisation de mot de passe est : ${code}`,
      '',
      'Ce code est valable 5 minutes.',
      'Si vous n\'avez pas demandé la réinitialisation de votre mot de passe, ignorez cet email.',
      '',
      '— L\'équipe Sécu-ERP',
    ].join('\n'),
    html: `
<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Réinitialisation de mot de passe — Sécu-ERP</title>
</head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:'Segoe UI',Helvetica,Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;padding:40px 16px;">
    <tr>
      <td align="center">
        <table width="480" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;">

          <!-- Header -->
          <tr>
            <td style="background:linear-gradient(135deg,#6366f1 0%,#a855f7 100%);padding:28px 32px;text-align:center;">
              <div style="display:inline-block;background:rgba(255,255,255,0.15);border-radius:10px;padding:10px 14px;margin-bottom:12px;">
                <span style="font-size:28px;">🔑</span>
              </div>
              <h1 style="margin:0;color:#ffffff;font-size:20px;font-weight:700;letter-spacing:-0.3px;">Sécu-ERP</h1>
              <p style="margin:4px 0 0;color:rgba(255,255,255,0.75);font-size:13px;">Réinitialisation de mot de passe</p>
            </td>
          </tr>

          <!-- Body -->
          <tr>
            <td style="padding:36px 32px;">
              <h2 style="margin:0 0 8px;font-size:17px;font-weight:600;color:#0f172a;">Demande de réinitialisation</h2>
              <p style="margin:0 0 24px;font-size:14px;color:#64748b;line-height:1.6;">
                Une demande de réinitialisation de mot de passe a été effectuée pour le compte <strong>${to}</strong>.<br/>
                Saisissez le code ci-dessous pour choisir votre nouveau mot de passe.
              </p>

              <!-- Code Box -->
              <div style="background:#f5f3ff;border:2px solid #ddd6fe;border-radius:10px;padding:24px;text-align:center;margin-bottom:24px;">
                <p style="margin:0 0 4px;font-size:11px;font-weight:600;color:#7c3aed;text-transform:uppercase;letter-spacing:1px;">Code de réinitialisation</p>
                <span style="font-size:40px;font-weight:800;letter-spacing:10px;color:#6d28d9;font-family:'Courier New',monospace;">${code}</span>
              </div>

              <p style="margin:0 0 8px;font-size:13px;color:#64748b;">
                ⏱️ <strong>Validité :</strong> 5 minutes — usage unique
              </p>
              <p style="margin:0;font-size:13px;color:#64748b;">
                🔒 Si vous n'êtes pas à l'origine de cette demande, vous pouvez ignorer cet email en toute sécurité.
              </p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:16px 32px 24px;border-top:1px solid #f1f5f9;">
              <p style="margin:0;font-size:11px;color:#94a3b8;text-align:center;">
                Sécu-ERP v1.0 — Service Sécurité<br/>
                Cet email a été généré automatiquement, ne pas y répondre.
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`,
  });
}
