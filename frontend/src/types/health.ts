export interface DatabaseStatus {
  connected: boolean;
  journal_mode: string;
  path: string;
}

export interface HealthResponse {
  status: "ok" | "degraded";
  app: string;
  version: string;
  database: DatabaseStatus;
  server_time: string;
  active_term: string;
}
