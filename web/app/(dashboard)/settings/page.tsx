'use client';

/**
 * app/(dashboard)/settings/page.tsx
 * Page des paramètres système, configuration IA avancée et gestion des utilisateurs (Admin).
 */
import { useState, useEffect, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import {
  Settings, Database, Brain, Activity, User, CheckCircle2, Save, Server,
  Users, Plus, X, AlertCircle, Eye, EyeOff, Sparkles, RefreshCw,
  KeyRound, Terminal, Check, ShieldCheck,
} from 'lucide-react';
import type { SessionUser } from '@/types';

interface AdminUser {
  id: string;
  name: string;
  email: string;
  mfaEnabled: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  role: { name: string };
}

export default function SettingsPage() {
  const { data: session } = useSession();
  const user = session?.user as SessionUser | undefined;
  const isAdmin = user?.role === 'ADMIN';

  // Paramètres système généraux
  const [aiMode, setAiMode] = useState<string>('mock');
  const [logInterval, setLogInterval] = useState<number>(3000);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadingSettings, setLoadingSettings] = useState(true);

  // Configuration OpenAI
  const [openaiApiKey, setOpenaiApiKey] = useState<string>('');
  const [hasOpenAiKey, setHasOpenAiKey] = useState<boolean>(false);
  const [showApiKey, setShowApiKey] = useState<boolean>(false);
  const [openaiModel, setOpenaiModel] = useState<string>('gpt-4o-mini');

  // Configuration Ollama
  const [ollamaUrl, setOllamaUrl] = useState<string>('http://localhost:11434');
  const [ollamaModel, setOllamaModel] = useState<string>('llama3.1');

  // État du test de connexion IA
  const [testingAI, setTestingAI] = useState<boolean>(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
    latencyMs?: number;
  } | null>(null);

  // ── Charger les vrais paramètres au montage ──
  useEffect(() => {
    fetch('/api/settings')
      .then((res) => res.json())
      .then((data) => {
        if (data.aiMode) setAiMode(data.aiMode);
        if (data.logInterval) setLogInterval(data.logInterval);
        if (data.hasOpenAiKey !== undefined) setHasOpenAiKey(data.hasOpenAiKey);
        if (data.openaiModel) setOpenaiModel(data.openaiModel);
        if (data.ollamaUrl) setOllamaUrl(data.ollamaUrl);
        if (data.ollamaModel) setOllamaModel(data.ollamaModel);
      })
      .catch(() => { })
      .finally(() => setLoadingSettings(false));
  }, []);

  // ── Enregistrer les paramètres ──
  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          aiMode,
          logInterval,
          openaiApiKey: openaiApiKey.trim() || undefined,
          openaiModel,
          ollamaUrl: ollamaUrl.trim(),
          ollamaModel: ollamaModel.trim(),
        }),
      });
      if (res.ok) {
        setSaved(true);
        if (openaiApiKey.trim()) {
          setHasOpenAiKey(true);
          setOpenaiApiKey(''); // Réinitialise le champ après sauvegarde
        }
        setTimeout(() => setSaved(false), 3000);
      }
    } finally {
      setSaving(false);
    }
  };

  // ── Tester la connexion du provider sélectionné ──
  const handleTestConnection = async () => {
    setTestingAI(true);
    setTestResult(null);
    try {
      const res = await fetch('/api/settings/test-ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: aiMode,
          openaiApiKey: openaiApiKey.trim() || undefined,
          openaiModel,
          ollamaUrl: ollamaUrl.trim(),
          ollamaModel: ollamaModel.trim(),
        }),
      });
      const data = await res.json();
      setTestResult(data);
    } catch {
      setTestResult({
        ok: false,
        message: 'Impossible de contacter le serveur pour tester la connexion.',
      });
    } finally {
      setTestingAI(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
          <Settings className="w-5 h-5 text-slate-500" />
          Paramètres du Système
        </h2>
        <p className="text-xs text-slate-500 font-medium mt-1">
          Gérez la configuration de la plateforme de supervision, du générateur de logs et du moteur d&apos;IA.
        </p>
      </div>

      {saved && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold flex items-center gap-2 shadow-xs transition-all">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Paramètres enregistrés avec succès.
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        {/* Profil utilisateur */}
        <div className="card p-5 space-y-4 bg-white border border-slate-200/80 shadow-xs">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
            <User className="w-4 h-4 text-blue-600" /> Utilisateur Connecté
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="text-slate-600 font-semibold block mb-1">Nom complet</label>
              <input type="text" disabled value={user?.name || ''} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 font-semibold disabled:opacity-80" />
            </div>
            <div>
              <label className="text-slate-600 font-semibold block mb-1">Adresse Email</label>
              <input type="text" disabled value={user?.email || ''} className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 font-semibold disabled:opacity-80" />
            </div>
            <div>
              <label className="text-slate-600 font-semibold block mb-1">Rôle Système</label>
              <span className="inline-block px-2.5 py-1 rounded bg-purple-50 border border-purple-200 text-purple-700 font-extrabold text-xs">
                {user?.role || ''}
              </span>
            </div>
          </div>
        </div>

        {/* Moteur IA */}
        <div className="card p-5 space-y-5 bg-white border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Brain className="w-4 h-4 text-purple-600" /> Configuration du Moteur d&apos;Analyse IA
            </h3>
            <span className="text-[11px] font-semibold text-purple-700 bg-purple-50 border border-purple-200 px-2 py-0.5 rounded-full flex items-center gap-1">
              <Sparkles className="w-3 h-3" /> Moteur actif : {aiMode.toUpperCase()}
            </span>
          </div>

          <div className="space-y-4 text-xs">
            <div>
              <label className="text-slate-700 font-bold block mb-2">Mode de fonctionnement IA</label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  {
                    value: 'mock',
                    title: 'Mock Interne',
                    desc: 'Simulateur local rapide sans clé API externe.',
                    badge: 'Aucun frais',
                  },
                  {
                    value: 'openai',
                    title: 'OpenAI API',
                    desc: 'Modèle gpt-4o / gpt-4o-mini via API distante.',
                    badge: hasOpenAiKey ? 'Clé configurée' : 'Clé requise',
                  },
                  {
                    value: 'ollama',
                    title: 'Ollama Local',
                    desc: 'LLM hébergé en local ou conteneur (llama3.1).',
                    badge: 'Auto-hébergé',
                  },
                ].map((opt) => {
                  const isSelected = aiMode === opt.value;
                  return (
                    <div
                      key={opt.value}
                      onClick={() => {
                        setAiMode(opt.value);
                        setTestResult(null);
                      }}
                      className={`p-3.5 rounded-xl border cursor-pointer flex flex-col justify-between transition-all select-none relative ${isSelected
                          ? 'border-purple-600 bg-purple-50/70 shadow-sm ring-2 ring-purple-500/20'
                          : 'border-slate-200 bg-white hover:bg-slate-50 hover:border-slate-300'
                        }`}
                    >
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <span className={`font-bold ${isSelected ? 'text-purple-950' : 'text-slate-900'}`}>
                            {opt.title}
                          </span>
                          {isSelected && (
                            <span className="w-2 h-2 rounded-full bg-purple-600 animate-pulse" />
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 font-medium leading-relaxed">
                          {opt.desc}
                        </p>
                      </div>
                      <div className="mt-3 pt-2 border-t border-slate-100 flex items-center justify-between">
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${isSelected
                            ? 'bg-purple-200/60 text-purple-800'
                            : 'bg-slate-100 text-slate-600'
                          }`}>
                          {opt.badge}
                        </span>
                        <span className="text-[11px] font-semibold text-purple-600">
                          {isSelected ? 'Sélectionné' : 'Choisir'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* ── SOUS-PANNEAU DYNAMIQUE DE CONFIGURATION & FONCTIONNALITÉ ── */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-4">
              {aiMode === 'mock' && (
                <div className="space-y-3">
                  <div className="flex items-start gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                    <div>
                      <h4 className="font-bold text-slate-900 text-xs">Simulateur Heuristique Interne (Mock)</h4>
                      <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                        Analyse les logs ERP en local via des algorithmes de détection éprouvés (attaques par force brute, connexions suspectes, élévation de privilèges). Aucun appel externe n&apos;est émis.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-[11px]">
                    <div className="p-2 bg-white rounded-lg border border-slate-200/80 flex items-center gap-1.5 text-slate-700">
                      <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" /> Zéro configuration
                    </div>
                    <div className="p-2 bg-white rounded-lg border border-slate-200/80 flex items-center gap-1.5 text-slate-700">
                      <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" /> 100% Hors-ligne
                    </div>
                    <div className="p-2 bg-white rounded-lg border border-slate-200/80 flex items-center gap-1.5 text-slate-700">
                      <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" /> Latence immédiate (&lt;5ms)
                    </div>
                  </div>
                </div>
              )}

              {aiMode === 'openai' && (
                <div className="space-y-3">
                  <div className="flex items-start gap-2">
                    <KeyRound className="w-4 h-4 text-blue-600 mt-0.5 shrink-0" />
                    <div className="flex-1">
                      <div className="flex items-center justify-between">
                        <h4 className="font-bold text-slate-900 text-xs">Paramètres de l&apos;API OpenAI</h4>
                        {hasOpenAiKey ? (
                          <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full flex items-center gap-1">
                            <Check className="w-3 h-3 text-emerald-600" /> Clé active enregistrée
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full flex items-center gap-1">
                            <AlertCircle className="w-3 h-3 text-amber-600" /> Aucune clé configurée
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Transmet les logs de manière sécurisée et anonymisée à OpenAI pour une analyse sémantique approfondie.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="text-slate-700 font-semibold block mb-1">
                        Clé API OpenAI (secret)
                      </label>
                      <div className="relative">
                        <input
                          type={showApiKey ? 'text' : 'password'}
                          placeholder={hasOpenAiKey ? '•••••••••••••••• (Clé déjà enregistrée)' : 'sk-proj-...'}
                          value={openaiApiKey}
                          disabled={!isAdmin}
                          onChange={(e) => setOpenaiApiKey(e.target.value)}
                          className="w-full pl-3 pr-9 py-2 bg-white border border-slate-200 rounded-lg text-slate-900 font-mono text-xs focus:outline-none focus:border-purple-500 disabled:opacity-60"
                        />
                        <button
                          type="button"
                          onClick={() => setShowApiKey(!showApiKey)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                        >
                          {showApiKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                      <span className="text-[10px] text-slate-400 block mt-1">
                        Laissez vide pour conserver la clé actuellement enregistrée.
                      </span>
                    </div>

                    <div>
                      <label className="text-slate-700 font-semibold block mb-1">
                        Modèle OpenAI
                      </label>
                      <select
                        value={openaiModel}
                        disabled={!isAdmin}
                        onChange={(e) => setOpenaiModel(e.target.value)}
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-slate-900 text-xs focus:outline-none focus:border-purple-500 disabled:opacity-60"
                      >
                        <option value="gpt-4o-mini">gpt-4o-mini (Recommandé - Rapide et économique)</option>
                        <option value="gpt-4o">gpt-4o (Modèle haute intelligence)</option>
                        <option value="gpt-3.5-turbo">gpt-3.5-turbo (Modèle standard)</option>
                      </select>
                      <span className="text-[10px] text-slate-400 block mt-1">
                        gpt-4o-mini offre le meilleur compromis latence/coût pour un SOC.
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {aiMode === 'ollama' && (
                <div className="space-y-3">
                  <div className="flex items-start gap-2">
                    <Terminal className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
                    <div>
                      <h4 className="font-bold text-slate-900 text-xs">Instance Ollama Locale / Docker</h4>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Exécute les modèles open source (Llama 3, Mistral) sur votre propre machine ou cluster Docker sans envoyer vos données à un tiers.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="text-slate-700 font-semibold block mb-1">
                        URL du serveur Ollama
                      </label>
                      <input
                        type="text"
                        value={ollamaUrl}
                        disabled={!isAdmin}
                        onChange={(e) => setOllamaUrl(e.target.value)}
                        placeholder="http://localhost:11434"
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-slate-900 font-mono text-xs focus:outline-none focus:border-purple-500 disabled:opacity-60"
                      />
                      <div className="flex gap-1.5 mt-1.5">
                        <button
                          type="button"
                          onClick={() => setOllamaUrl('http://localhost:11434')}
                          className="text-[10px] text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200 rounded px-1.5 py-0.5 font-medium transition-colors"
                        >
                          localhost:11434
                        </button>
                        <button
                          type="button"
                          onClick={() => setOllamaUrl('http://host.docker.internal:11434')}
                          className="text-[10px] text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200 rounded px-1.5 py-0.5 font-medium transition-colors"
                        >
                          Docker host.internal
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="text-slate-700 font-semibold block mb-1">
                        Nom du modèle Ollama
                      </label>
                      <input
                        type="text"
                        value={ollamaModel}
                        disabled={!isAdmin}
                        onChange={(e) => setOllamaModel(e.target.value)}
                        placeholder="llama3.1"
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-slate-900 text-xs focus:outline-none focus:border-purple-500 disabled:opacity-60"
                      />
                      <div className="flex gap-1.5 mt-1.5">
                        {['llama3.1', 'llama3', 'mistral', 'phi3'].map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setOllamaModel(m)}
                            className="text-[10px] text-slate-600 bg-white hover:bg-slate-100 border border-slate-200 rounded px-1.5 py-0.5 font-medium transition-colors"
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* BOUTON TESTER LA FONCTIONNALITÉ & RÉSULTAT EN DIRECT */}
              <div className="pt-2 border-t border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={testingAI}
                  onClick={handleTestConnection}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold text-purple-700 bg-purple-100 hover:bg-purple-200 border border-purple-300 transition-colors disabled:opacity-50 shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${testingAI ? 'animate-spin' : ''}`} />
                  {testingAI
                    ? 'Test de connexion en cours...'
                    : `Tester la connexion ${aiMode === 'mock' ? 'Mock' : aiMode === 'openai' ? 'OpenAI' : 'Ollama'}`}
                </button>

                {testResult && (
                  <div
                    className={`flex-1 p-2.5 rounded-lg border text-xs font-semibold flex items-center gap-2 transition-all ${testResult.ok
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-red-50 border-red-200 text-red-800'
                      }`}
                  >
                    {testResult.ok ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                    )}
                    <div className="flex-1">
                      <span>{testResult.message}</span>
                      {testResult.latencyMs !== undefined && (
                        <span className="text-[10px] opacity-75 font-normal ml-2">
                          ({testResult.latencyMs} ms)
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {!isAdmin && (
              <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-2.5 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                Vous êtes connecté en consultation. Seul un administrateur peut enregistrer ces paramètres en base de données.
              </p>
            )}
          </div>
        </div>

        {/* Générateur de logs */}
        <div className="card p-5 space-y-4 bg-white border border-slate-200/80 shadow-xs">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
            <Activity className="w-4 h-4 text-emerald-600" /> Générateur de Logs Simulés (Docker)
          </h3>
          <div className="space-y-3 text-xs">
            <label className="text-slate-600 font-semibold block">Fréquence de génération des logs</label>
            <select
              value={logInterval}
              disabled={!isAdmin}
              onChange={(e) => setLogInterval(Number(e.target.value))}
              className="w-full sm:w-64 px-3 py-2 bg-white border border-slate-200 rounded-lg text-slate-900 font-medium focus:outline-none focus:border-blue-500 disabled:opacity-60"
            >
              <option value={1000}>Toutes les 1 seconde (Intensif)</option>
              <option value={3000}>Toutes les 3 secondes (Standard)</option>
              <option value={5000}>Toutes les 5 secondes (Lent)</option>
            </select>
          </div>
        </div>

        {/* Infra */}
        <div className="card p-5 space-y-4 bg-white border border-slate-200/80 shadow-xs">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
            <Database className="w-4 h-4 text-blue-600" /> État des Services d&apos;Infrastructure
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between">
              <span className="text-slate-900 font-bold flex items-center gap-2"><Database className="w-4 h-4 text-emerald-600" /> PostgreSQL</span>
              <span className="text-[10px] text-emerald-700 font-extrabold px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200">Connecté (Port 5432)</span>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between">
              <span className="text-slate-900 font-bold flex items-center gap-2"><Server className="w-4 h-4 text-blue-600" /> n8n Automation</span>
              <span className="text-[10px] text-blue-700 font-extrabold px-2 py-0.5 rounded bg-blue-50 border border-blue-200">Opérationnel (Port 5678)</span>
            </div>
          </div>
        </div>

        {isAdmin && (
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving || loadingSettings}
              className="btn-primary inline-flex items-center gap-2 disabled:opacity-50 px-5 py-2.5 text-xs font-bold"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Enregistrement...' : 'Enregistrer la configuration'}
            </button>
          </div>
        )}
      </form>

      {/* ── Gestion des utilisateurs (Admin uniquement) ── */}
      {isAdmin && <UserManagementSection />}
    </div>
  );
}

function UserManagementSection() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'EMPLOYE' });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/users');
      const data = await res.json();
      setUsers(data.data || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadUsers(); }, [loadUsers]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Erreur lors de la création.');
        return;
      }
      setForm({ name: '', email: '', password: '', role: 'EMPLOYE' });
      setShowForm(false);
      loadUsers();
    } catch {
      setError('Erreur réseau.');
    } finally {
      setSubmitting(false);
    }
  };

  const roleBadge = (role: string) => {
    const styles: Record<string, string> = {
      ADMIN: 'bg-purple-50 border-purple-200 text-purple-700',
      ANALYSTE: 'bg-blue-50 border-blue-200 text-blue-700',
      EMPLOYE: 'bg-slate-50 border-slate-200 text-slate-600',
    };
    return styles[role] || styles.EMPLOYE;
  };

  return (
    <div className="card p-5 space-y-4 bg-white border border-slate-200/80 shadow-xs">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
          <Users className="w-4 h-4 text-blue-600" /> Gestion des utilisateurs
        </h3>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 transition-colors"
        >
          {showForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          {showForm ? 'Annuler' : 'Ajouter un utilisateur'}
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleCreate} className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
          {error && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input required placeholder="Nom complet" value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-200 text-xs" />
            <input required type="email" placeholder="Adresse email" value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-200 text-xs" />
            <input required type="text" placeholder="Mot de passe temporaire" value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-200 text-xs" />
            <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}
              className="px-3 py-2 rounded-lg border border-slate-200 text-xs">
              <option value="EMPLOYE">Employé (accès limité)</option>
              <option value="ANALYSTE">Analyste sécurité</option>
              <option value="ADMIN">Administrateur</option>
            </select>
          </div>
          <button type="submit" disabled={submitting}
            className="btn-primary text-xs px-4 py-2 disabled:opacity-50">
            {submitting ? 'Création...' : 'Créer le compte'}
          </button>
        </form>
      )}

      {loading ? (
        <div className="space-y-2">
          {[...Array(3)].map((_, i) => <div key={i} className="skeleton h-10 w-full rounded-lg" />)}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-100">
                <th className="pb-2 font-semibold">Nom</th>
                <th className="pb-2 font-semibold">Email</th>
                <th className="pb-2 font-semibold">Rôle</th>
                <th className="pb-2 font-semibold">MFA</th>
                <th className="pb-2 font-semibold">Dernière connexion</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="py-2.5 font-semibold text-slate-900">{u.name}</td>
                  <td className="py-2.5 text-slate-600">{u.email}</td>
                  <td className="py-2.5">
                    <span className={`px-2 py-0.5 rounded border font-bold text-[10px] ${roleBadge(u.role.name)}`}>
                      {u.role.name}
                    </span>
                  </td>
                  <td className="py-2.5 text-slate-600">{u.mfaEnabled ? 'Activé' : '—'}</td>
                  <td className="py-2.5 text-slate-500">
                    {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString('fr-FR') : 'Jamais connecté'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}