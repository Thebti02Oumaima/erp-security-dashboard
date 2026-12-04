/**
 * app/(dashboard)/profile/page.tsx
 * Page "Mon profil" : affiche les infos du compte connecté et permet
 * de changer son propre mot de passe.
 */
'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { User, Shield, ShieldCheck, ShieldOff, KeyRound, Loader2 } from 'lucide-react';

interface ProfileData {
    name: string;
    email: string;
    role: string;
    mfaEnabled: boolean;
    lastLoginAt: string | null;
}

export default function ProfilePage() {
    const router = useRouter();
    const [profile, setProfile] = useState<ProfileData | null>(null);
    const [chargement, setChargement] = useState(true);

    // Champs du formulaire de changement de mot de passe
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [envoiEnCours, setEnvoiEnCours] = useState(false);

    useEffect(() => {
        chargerProfil();
        // Désactivation ciblée : chargerProfil n'est pas mémoïsée, l'ajouter
        // aux dépendances provoquerait une boucle de re-fetch à chaque rendu.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    async function chargerProfil() {
        try {
            const res = await fetch('/api/profile');
            if (res.status === 401) {
                router.push('/login');
                return;
            }
            if (!res.ok) throw new Error('Impossible de charger le profil');
            const data: ProfileData = await res.json();
            setProfile(data);
        } catch {
            toast.error('Erreur lors du chargement du profil');
        } finally {
            setChargement(false);
        }
    }

    async function handleChangePassword(e: React.FormEvent) {
        e.preventDefault();

        if (newPassword !== confirmPassword) {
            toast.error('La confirmation ne correspond pas au nouveau mot de passe');
            return;
        }
        if (newPassword.length < 8) {
            toast.error('Le nouveau mot de passe doit contenir au moins 8 caractères');
            return;
        }

        setEnvoiEnCours(true);
        try {
            const res = await fetch('/api/profile', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
            });

            const data = await res.json();

            if (!res.ok) {
                toast.error(data.error ?? 'Erreur lors du changement de mot de passe');
                return;
            }

            toast.success('Mot de passe mis à jour avec succès');
            setCurrentPassword('');
            setNewPassword('');
            setConfirmPassword('');
        } catch {
            toast.error('Erreur réseau, veuillez réessayer');
        } finally {
            setEnvoiEnCours(false);
        }
    }

    if (chargement) {
        return (
            <div className="flex items-center justify-center h-64">
                <Loader2 className="w-6 h-6 animate-spin text-blue-400" />
            </div>
        );
    }

    if (!profile) {
        return (
            <div className="p-8 text-center text-[#8b949e]">
                Impossible de charger les informations du profil.
            </div>
        );
    }

    return (
        <div className="max-w-2xl mx-auto p-6 space-y-6">
            <div>
                <h1 className="text-2xl font-bold text-white">Mon profil</h1>
                <p className="text-sm text-[#8b949e] mt-1">
                    Gérez vos informations de compte et votre sécurité.
                </p>
            </div>

            {/* Carte informations du compte */}
            <div className="card p-6 space-y-4">
                <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-full bg-blue-600/20 border border-blue-500/30 flex items-center justify-center">
                        <User className="w-6 h-6 text-blue-400" />
                    </div>
                    <div>
                        <p className="text-white font-semibold">{profile.name}</p>
                        <p className="text-sm text-[#8b949e]">{profile.email}</p>
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-4 pt-4 border-t border-[#30363d]">
                    <div>
                        <p className="text-xs text-[#8b949e] uppercase tracking-wide mb-1">Rôle</p>
                        <p className="text-sm text-white flex items-center gap-1.5">
                            <Shield className="w-4 h-4 text-[#484f58]" />
                            {profile.role}
                        </p>
                    </div>
                    <div>
                        <p className="text-xs text-[#8b949e] uppercase tracking-wide mb-1">
                            Authentification à deux facteurs
                        </p>
                        <p className="text-sm flex items-center gap-1.5">
                            {profile.mfaEnabled ? (
                                <>
                                    <ShieldCheck className="w-4 h-4 text-green-400" />
                                    <span className="text-green-400">Activée</span>
                                </>
                            ) : (
                                <>
                                    <ShieldOff className="w-4 h-4 text-[#484f58]" />
                                    <span className="text-[#8b949e]">Désactivée</span>
                                </>
                            )}
                        </p>
                    </div>
                </div>

                {profile.lastLoginAt && (
                    <div className="pt-4 border-t border-[#30363d]">
                        <p className="text-xs text-[#8b949e] uppercase tracking-wide mb-1">
                            Dernière connexion
                        </p>
                        <p className="text-sm text-white">
                            {new Date(profile.lastLoginAt).toLocaleString('fr-FR')}
                        </p>
                    </div>
                )}
            </div>

            {/* Carte changement de mot de passe */}
            <div className="card p-6">
                <div className="flex items-center gap-2 mb-4">
                    <KeyRound className="w-5 h-5 text-blue-400" />
                    <h2 className="text-lg font-semibold text-white">Changer le mot de passe</h2>
                </div>

                <form onSubmit={handleChangePassword} className="space-y-4" autoComplete="off">
                    <div className="space-y-1.5">
                        <label htmlFor="current-password" className="block text-sm font-medium text-[#8b949e]">
                            Mot de passe actuel
                        </label>
                        <input
                            id="current-password"
                            type="password"
                            value={currentPassword}
                            onChange={(e) => setCurrentPassword(e.target.value)}
                            className="input"
                            autoComplete="current-password"
                            required
                        />
                    </div>

                    <div className="space-y-1.5">
                        <label htmlFor="new-password" className="block text-sm font-medium text-[#8b949e]">
                            Nouveau mot de passe
                        </label>
                        <input
                            id="new-password"
                            type="password"
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            className="input"
                            autoComplete="new-password"
                            minLength={8}
                            required
                        />
                    </div>

                    <div className="space-y-1.5">
                        <label htmlFor="confirm-password" className="block text-sm font-medium text-[#8b949e]">
                            Confirmer le nouveau mot de passe
                        </label>
                        <input
                            id="confirm-password"
                            type="password"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            className="input"
                            autoComplete="new-password"
                            minLength={8}
                            required
                        />
                    </div>

                    <button type="submit" disabled={envoiEnCours} className="btn-primary w-full justify-center py-2.5">
                        {envoiEnCours ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                            'Mettre à jour le mot de passe'
                        )}
                    </button>
                </form>
            </div>
        </div>
    );
}
