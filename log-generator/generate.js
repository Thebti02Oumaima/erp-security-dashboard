/**
 * Générateur de logs fictifs pour simuler l'activité d'un ERP.
 * Insère périodiquement des événements (connexions, appels API, erreurs)
 * dans la table `Log` de PostgreSQL.
 */
const { Client } = require("pg");

const INTERVAL_MS = Number(process.env.INTERVAL_MS || 3000);
const DATABASE_URL = process.env.DATABASE_URL;

const USERS = [
  "m.ben-amor",     // Mohamed Ben Amor
  "a.chaouch",      // Amine Chaouch
  "s.ben-ali",      // Sara Ben Ali
  "y.trabelsi",     // Youssef Trabelsi
  "m.driss",        // Meriem Driss
  "k.mansouri",     // Khalil Mansouri
  "svc-billing",    // Service Facturation
  "svc-hr",         // Service RH
];
const TYPES = ["login_attempt", "api_call", "server_error"];
const IPS = ["192.168.1.45", "192.168.1.12", "10.0.4.12", "41.226.12.8", "203.0.113.7"];

function randomFrom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function buildFakeLog() {
  const type = randomFrom(TYPES);
  const base = {
    type,
    source_ip: randomFrom(IPS),
    user_ref: randomFrom(USERS),
    timestamp: new Date(),
  };

  if (type === "login_attempt") {
    base.status = Math.random() < 0.2 ? "failed" : "success";
    base.raw_data = { endpoint: "/api/auth/login" };
  } else if (type === "api_call") {
    base.status = Math.random() < 0.05 ? "unauthorized" : "ok";
    base.raw_data = { endpoint: randomFrom(["/api/invoices", "/api/employees", "/api/stock"]) };
  } else {
    base.status = "error_500";
    base.raw_data = { endpoint: "/api/reports", message: "Internal Server Error" };
  }
  return base;
}

async function main() {
  if (!DATABASE_URL) {
    console.error("DATABASE_URL manquant. Copiez .env.example vers .env et complétez-le.");
    process.exit(1);
  }

  const client = new Client({ connectionString: DATABASE_URL });
  // Connexion perdue (redémarrage PostgreSQL…) : on quitte en erreur pour que
  // la politique `restart: unless-stopped` relance proprement le conteneur.
  client.on("error", (err) => {
    console.error("Connexion PostgreSQL perdue :", err.message);
    process.exit(1);
  });
  await client.connect();
  console.log(`Générateur de logs démarré (intervalle : ${INTERVAL_MS}ms)`);

  setInterval(async () => {
    const log = buildFakeLog();
    try {
      await client.query(
        `INSERT INTO "Log" (id, type, "sourceIp", "userRef", status, timestamp, "rawData")
         VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6)`,
        [log.type, log.source_ip, log.user_ref, log.status, log.timestamp, log.raw_data]
      );
      console.log(`[${log.timestamp.toISOString()}] ${log.type} — ${log.status} (${log.user_ref})`);
    } catch (err) {
      console.error("Erreur d'insertion :", err.message);
    }
  }, INTERVAL_MS);
}

main().catch((err) => {
  console.error("Démarrage impossible :", err.message);
  process.exit(1);
});

// Arrêt propre sur `docker compose stop` (SIGTERM)
process.on("SIGTERM", () => process.exit(0));
