import { useCallback, useEffect, useState } from "react";
import { Info } from "lucide-react";
import {
  Layout,
  NAV_ITEMS,
  type ConnectionState,
  type NavKey,
} from "./components/Layout";
import { Dashboard } from "./pages/Dashboard";
import { fetchHealth } from "./services/api";
import type { HealthResponse } from "./types/health";

export function App() {
  const [activeNav, setActiveNav] = useState<NavKey>("dashboard");
  const [activeTerm, setActiveTerm] = useState<string>("2026-2027 1. Dönem");
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [darkMode, setDarkMode] = useState<boolean>(false);

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadHealth = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchHealth();
      setHealth(data);
      if (data.active_term) {
        setActiveTerm(data.active_term);
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Bilinmeyen bağlantı hatası";
      setError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, [darkMode]);

  const connectionState: ConnectionState = loading
    ? "checking"
    : error || health?.status !== "ok"
      ? "error"
      : "connected";

  const activeNavMeta = NAV_ITEMS.find((item) => item.key === activeNav);

  return (
    <Layout
      activeNav={activeNav}
      onSelectNav={setActiveNav}
      activeTerm={activeTerm}
      onChangeTerm={setActiveTerm}
      connectionState={connectionState}
      sidebarCollapsed={sidebarCollapsed}
      onToggleSidebar={() => setSidebarCollapsed((prev) => !prev)}
      darkMode={darkMode}
      onToggleDarkMode={() => setDarkMode((prev) => !prev)}
    >
      {activeNav === "dashboard" ? (
        <Dashboard
          health={health}
          loading={loading}
          error={error}
          onRetry={() => void loadHealth()}
        />
      ) : (
        <div className="max-w-3xl mx-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center space-y-3">
          <div className="w-11 h-11 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center mx-auto">
            <Info className="w-5 h-5" />
          </div>
          <h1 className="text-xl font-display font-bold">
            {activeNavMeta?.label ?? "Modül"}
          </h1>
          <p className="text-sm text-[var(--text-secondary)] max-w-md mx-auto">
            Bu modül, geliştirme yol haritasındaki ilgili fazda devreye
            alınacaktır. Şu anda Faz 0 iskelet mimarisi aktiftir.
          </p>
        </div>
      )}
    </Layout>
  );
}

export default App;
