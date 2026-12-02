// ─────────────────────────────────────────────
//  Shared TypeScript types — ERP Security Dashboard
// ─────────────────────────────────────────────

// ── Enums ────────────────────────────────────

export type LogType =
  | 'login_attempt'
  | 'login_failed'
  | 'api_call'
  | 'api_unauthorized'
  | 'server_error'
  | 'unusual_activity'
  | 'data_export'
  | 'permission_change'
  | 'role_change'
  | 'permission_grant';

export type LogStatus =
  | 'success'
  | 'failed'
  | 'unauthorized'
  | 'ok'
  | 'error_500'
  | 'blocked'
  | 'warning';

export type Severity = 'critical' | 'high' | 'medium' | 'low' | 'info';

export type AlertStatus = 'nouvelle' | 'en_cours' | 'resolue' | 'ignoree';

export type UserRole = 'ADMIN' | 'ANALYSTE' | 'EMPLOYE';

export type AiMode = 'mock' | 'openai' | 'ollama';

// ── Core models ──────────────────────────────

export interface Log {
  id: string;
  type: LogType;
  sourceIp: string;
  userRef?: string | null;
  status: LogStatus;
  severity: Severity;
  timestamp: string; // ISO string (serialized from Date)
  rawData?: Record<string, unknown> | null;
  score?: AnomalyScore | null;
  alerts?: Alert[];
}

export interface Alert {
  id: string;
  logId: string;
  severity: Severity;
  status: AlertStatus;
  title: string;
  description?: string | null;
  createdAt: string;
  resolvedAt?: string | null;
  log?: Log;
}

export interface AnomalyScore {
  id: string;
  logId: string;
  score: number;       // 0–100
  modelVersion: string;
  explanation?: string | null;
  category?: string | null;
  recommendations?: string[] | null;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  mfaEnabled: boolean;
  createdAt: string;
}

// ── Dashboard stats ───────────────────────────

export interface DashboardStats {
  totalConnections: number;
  failedLogins: number;
  suspiciousApiCalls: number;
  serverErrors: number;
  activeAlerts: number;
  unusualActivities: number;
  riskScore: number; // 0–100 global
  // Trend vs previous period (percentage)
  trends: {
    totalConnections: number;
    failedLogins: number;
    suspiciousApiCalls: number;
    serverErrors: number;
    activeAlerts: number;
  };
}

export interface TimeSeriesPoint {
  hour: string;  // "HH:00"
  date: string;  // ISO date string
  connections: number;
  failures: number;
  apiErrors: number;
  serverErrors: number;
}

export interface SeverityDistribution {
  severity: Severity;
  count: number;
  percentage: number;
}

// ── API request/response types ────────────────

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface LogFilters {
  type?: LogType;
  severity?: Severity;
  status?: LogStatus;
  userRef?: string;
  sourceIp?: string;
  startDate?: string;
  endDate?: string;
  search?: string;
  page?: number;
  pageSize?: number;
  sortBy?: 'timestamp' | 'severity' | 'type';
  sortOrder?: 'asc' | 'desc';
}

export interface AlertFilters {
  severity?: Severity;
  status?: AlertStatus;
  startDate?: string;
  endDate?: string;
  page?: number;
  pageSize?: number;
}

// ── AI Analysis types ─────────────────────────

export interface AIAnalysisRequest {
  logIds?: string[];
  limit?: number;   // analyze last N logs
}

export interface AIAnalysisResult {
  analyzedCount: number;
  globalRiskScore: number;         // 0–100
  globalRiskLevel: Severity;
  detectedPatterns: DetectedPattern[];
  recommendations: string[];
  summary: string;
  modelVersion: string;
  analyzedAt: string;
}

export interface DetectedPattern {
  type: string;
  description: string;
  affectedUsers: string[];
  affectedIps: string[];
  severity: Severity;
  confidence: number; // 0–1
  count: number;
}

// ── Auth / Session ────────────────────────────

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

// ── n8n webhook payload ───────────────────────

export interface N8nWebhookPayload {
  event: 'alert' | 'report';
  secret: string;
  data: {
    logId?: string;
    severity?: Severity;
    title?: string;
    description?: string;
    timestamp?: string;
  };
}
