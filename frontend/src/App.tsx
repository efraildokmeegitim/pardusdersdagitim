import { useCallback, useEffect, useState } from "react";
import { Info } from "lucide-react";
import { CommandPalette } from "./components/CommandPalette";
import {
  Layout,
  NAV_ITEMS,
  type ConnectionState,
  type NavKey,
} from "./components/Layout";
import { Courses } from "./pages/Courses";
import { BellSystem } from "./pages/BellSystem";
import { Dashboard } from "./pages/Dashboard";
import { Definitions } from "./pages/Definitions";
import { DutySchedule } from "./pages/DutySchedule";
import { EkDers } from "./pages/EkDers";
import { Exams } from "./pages/Exams";
import { IbeManagement } from "./pages/IbeManagement";
import { KioskBoard } from "./pages/KioskBoard";
import { Leaves } from "./pages/Leaves";
import { Settings } from "./pages/Settings";
import { Timetable } from "./pages/Timetable";
import {
  fetchHealth,
  getTermSummary,
  listProgramVersions,
  listTerms,
  seedDemoData,
} from "./services/api";
import type { HealthResponse } from "./types/health";
import type {
  AcademicTerm,
  ProgramVersion,
  TermSummaryStats,
} from "./types/definitions";

export function App() {
  const [activeNav, setActiveNav] = useState<NavKey>("dashboard");
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [darkMode, setDarkMode] = useState<boolean>(false);

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [terms, setTerms] = useState<AcademicTerm[]>([]);
  const [selectedTermId, setSelectedTermId] = useState<number | null>(null);
  const [versions, setVersions] = useState<ProgramVersion[]>([]);
  const [selectedVersionId, setSelectedVersionId] = useState<number | null>(null);
  const [summary, setSummary] = useState<TermSummaryStats | null>(null);
  const [seeding, setSeeding] = useState<boolean>(false);
  const [commandOpen, setCommandOpen] = useState<boolean>(false);
  const [timetableTarget, setTimetableTarget] = useState<{
    viewMode: "class" | "teacher" | "room";
    entityId: number;
  } | null>(null);

  const loadTermContext = useCallback(
    async (termId: number, preferVersionId?: number) => {
      const [verList, sumData] = await Promise.all([
        listProgramVersions(termId),
        getTermSummary(termId),
      ]);
      setVersions(verList);
      setSummary(sumData);
      if (verList.length > 0) {
        const chosen =
          (preferVersionId && verList.find((v) => v.id === preferVersionId)) ||
          verList.find((v) => v.status === "active") ||
          verList[verList.length - 1];
        setSelectedVersionId(chosen.id);
      } else {
        setSelectedVersionId(null);
      }
    },
    []
  );

  const loadAll = useCallback(
    async (preferTermId?: number, preferVersionId?: number) => {
      setLoading(true);
      setError(null);
      try {
        const [healthData, termList] = await Promise.all([
          fetchHealth(),
          listTerms(),
        ]);
        setHealth(healthData);
        setTerms(termList);

        if (termList.length > 0) {
          const chosenTerm =
            (preferTermId && termList.find((t) => t.id === preferTermId)) ||
            termList.find((t) => t.is_active) ||
            termList[0];
          setSelectedTermId(chosenTerm.id);
          await loadTermContext(chosenTerm.id, preferVersionId);
        } else {
          setSelectedTermId(null);
          setVersions([]);
          setSelectedVersionId(null);
          setSummary(null);
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Bilinmeyen bağlantı hatası";
        setError(message);
      } finally {
        setLoading(false);
      }
    },
    [loadTermContext]
  );

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, [darkMode]);

  const handleSelectTerm = async (termId: number) => {
    setSelectedTermId(termId);
    await loadTermContext(termId);
  };

  const handleSeedDemo = async () => {
    setSeeding(true);
    try {
      const term = await seedDemoData();
      await loadAll(term.id);
    } finally {
      setSeeding(false);
    }
  };

  const connectionState: ConnectionState = loading
    ? "checking"
    : error || health?.status !== "ok"
      ? "error"
      : "connected";

  const selectedTerm = terms.find((t) => t.id === selectedTermId) ?? null;
  const selectedVersion =
    versions.find((v) => v.id === selectedVersionId) ?? null;
  const activeNavMeta = NAV_ITEMS.find((item) => item.key === activeNav);

  if (
    typeof window !== "undefined" &&
    window.location.pathname.startsWith("/kiosk")
  ) {
    return <KioskBoard />;
  }

  return (
    <Layout
      activeNav={activeNav}
      onSelectNav={setActiveNav}
      terms={terms}
      selectedTermId={selectedTermId}
      onSelectTerm={(id) => void handleSelectTerm(id)}
      versions={versions}
      selectedVersionId={selectedVersionId}
      onSelectVersion={setSelectedVersionId}
      connectionState={connectionState}
      sidebarCollapsed={sidebarCollapsed}
      onToggleSidebar={() => setSidebarCollapsed((prev) => !prev)}
      darkMode={darkMode}
      onToggleDarkMode={() => setDarkMode((prev) => !prev)}
      onOpenCommandPalette={() => setCommandOpen(true)}
    >
      <CommandPalette
        open={commandOpen}
        termId={selectedTermId}
        onClose={() => setCommandOpen(false)}
        onNavigate={(nav) => setActiveNav(nav)}
        onJumpToTimetable={(viewMode, entityId) => {
          setTimetableTarget({ viewMode, entityId });
          setActiveNav("timetable");
        }}
      />
      {activeNav === "dashboard" ? (
        <Dashboard
          health={health}
          loading={loading}
          error={error}
          onRetry={() => void loadAll(selectedTermId ?? undefined, selectedVersionId ?? undefined)}
          selectedTerm={selectedTerm}
          activeVersion={selectedVersion}
          summary={summary}
          seeding={seeding}
          onSeedDemo={() => void handleSeedDemo()}
          onGoDefinitions={() => setActiveNav("definitions")}
          onNavigate={(nav) => setActiveNav(nav)}
        />
      ) : activeNav === "definitions" ? (
        <Definitions
          terms={terms}
          selectedTerm={selectedTerm}
          versions={versions}
          selectedVersion={selectedVersion}
          onRefreshAll={loadAll}
        />
      ) : activeNav === "timetable" ? (
        <Timetable
          selectedTerm={selectedTerm}
          versions={versions}
          selectedVersion={selectedVersion}
          initialTarget={timetableTarget}
        />
      ) : activeNav === "duty" ? (
        <DutySchedule
          selectedTerm={selectedTerm}
          selectedVersion={selectedVersion}
        />
      ) : activeNav === "leaves" ? (
        <Leaves selectedTerm={selectedTerm} />
      ) : activeNav === "ekders" ? (
        <EkDers selectedTerm={selectedTerm} />
      ) : activeNav === "courses" ? (
        <Courses selectedTerm={selectedTerm} />
      ) : activeNav === "exams" ? (
        <Exams selectedTerm={selectedTerm} />
      ) : activeNav === "ibe" ? (
        <IbeManagement
          selectedTerm={selectedTerm}
          selectedVersion={selectedVersion}
        />
      ) : activeNav === "bell" ? (
        <BellSystem selectedTerm={selectedTerm} />
      ) : activeNav === "kiosk" ? (
        <KioskBoard />
      ) : activeNav === "settings" ? (
        <Settings
          selectedTerm={selectedTerm}
          selectedVersion={selectedVersion}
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
            alınacaktır. Şu anda Faz 1 (Temel Tanımlamalar) aktiftir.
          </p>
        </div>
      )}
    </Layout>
  );
}

export default App;
