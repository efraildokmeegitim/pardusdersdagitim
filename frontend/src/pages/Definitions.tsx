import { useEffect, useState } from "react";
import {
  Building2,
  CalendarOff,
  CalendarRange,
  GraduationCap,
  Layers,
  Lock,
  School,
  Upload,
  Users,
} from "lucide-react";
import type {
  AcademicTerm,
  ProgramVersion,
  TermSummaryStats,
} from "../types/definitions";
import { getTermSummary } from "../services/api";
import { TermsTab } from "../components/definitions/TermsTab";
import { SchoolTab } from "../components/definitions/SchoolTab";
import { HolidaysTab } from "../components/definitions/HolidaysTab";
import { DepartmentsRoomsTab } from "../components/definitions/DepartmentsRoomsTab";
import { TeachersTab } from "../components/definitions/TeachersTab";
import { ClassesSubjectsTab } from "../components/definitions/ClassesSubjectsTab";
import { AssignmentsTab } from "../components/definitions/AssignmentsTab";
import { ImportCenterTab } from "../components/definitions/ImportCenterTab";

type TabKey =
  | "terms"
  | "school"
  | "holidays"
  | "departments"
  | "teachers"
  | "classes"
  | "assignments"
  | "imports";

const TABS: { key: TabKey; step: number; label: string; icon: typeof CalendarRange }[] = [
  { key: "terms", step: 1, label: "Dönem & Sürümler", icon: CalendarRange },
  { key: "school", step: 2, label: "Okul & Zil Saatleri", icon: School },
  { key: "holidays", step: 3, label: "Tatil Takvimi", icon: CalendarOff },
  { key: "departments", step: 4, label: "Alanlar & Atölyeler", icon: Building2 },
  { key: "teachers", step: 5, label: "Öğretmenler", icon: Users },
  { key: "classes", step: 6, label: "Sınıflar & Dersler", icon: GraduationCap },
  { key: "assignments", step: 7, label: "Ders Atamaları", icon: Layers },
  { key: "imports", step: 8, label: "Veri İçe Aktar", icon: Upload },
];

interface DefinitionsProps {
  terms: AcademicTerm[];
  selectedTerm: AcademicTerm | null;
  versions: ProgramVersion[];
  selectedVersion: ProgramVersion | null;
  onRefreshAll: (selectTermId?: number, selectVersionId?: number) => Promise<void>;
}

export function Definitions({
  terms,
  selectedTerm,
  versions,
  selectedVersion,
  onRefreshAll,
}: DefinitionsProps) {
  const [activeTab, setActiveTab] = useState<TabKey>("terms");
  const [summary, setSummary] = useState<TermSummaryStats | null>(null);
  const readonly = selectedTerm?.is_readonly ?? false;

  useEffect(() => {
    if (!selectedTerm) {
      setSummary(null);
      return;
    }
    let cancelled = false;
    void getTermSummary(selectedTerm.id)
      .then((data) => {
        if (!cancelled) setSummary(data);
      })
      .catch(() => {
        if (!cancelled) setSummary(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedTerm, activeTab]);

  const getTabBadgeCount = (key: TabKey): number | null => {
    if (key === "terms") return selectedTerm ? versions.length : terms.length;
    if (!summary) return null;
    if (key === "departments") return summary.rooms;
    if (key === "teachers") return summary.teachers_active;
    if (key === "classes") return summary.classes;
    if (key === "assignments") return summary.assignments;
    return null;
  };

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight">
            Temel Tanımlamalar
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mt-0.5">
            Dönem arşivi, çoklu program sürümleri, okul zil saatleri, öğretmen
            ve MTAL atölye tanımları
          </p>
        </div>

        {selectedTerm && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-3 py-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-medium shadow-[var(--shadow-xs)]">
              {selectedTerm.name}
            </span>
            {selectedVersion && (
              <span className="px-3 py-1 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-semibold">
                {selectedVersion.name}
              </span>
            )}
            {readonly && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--status-warn-bg)] text-[var(--status-warn)] text-xs font-medium">
                <Lock className="w-3 h-3" />
                Salt-Okunur
              </span>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 shadow-[var(--shadow-xs)]">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const disabled =
            tab.key !== "terms" && tab.key !== "imports" && !selectedTerm;
          const isActive = activeTab === tab.key;
          const badgeCount = getTabBadgeCount(tab.key);
          return (
            <button
              key={tab.key}
              type="button"
              disabled={disabled}
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-all duration-150 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                isActive
                  ? "bg-[var(--accent)] text-white shadow-[var(--shadow-xs)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              <span
                className={`w-4 h-4 rounded-full text-[10px] font-bold flex items-center justify-center tabular-nums ${
                  isActive
                    ? "bg-white/20 text-white"
                    : "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]"
                }`}
              >
                {tab.step}
              </span>
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
              {badgeCount !== null && (
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-semibold tabular-nums ${
                    isActive
                      ? "bg-white/20 text-white"
                      : "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]"
                  }`}
                >
                  {badgeCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {activeTab === "terms" && (
        <TermsTab
          terms={terms}
          selectedTerm={selectedTerm}
          versions={versions}
          onRefreshAll={onRefreshAll}
        />
      )}
      {selectedTerm && activeTab === "school" && (
        <SchoolTab termId={selectedTerm.id} readonly={readonly} />
      )}
      {selectedTerm && activeTab === "holidays" && (
        <HolidaysTab termId={selectedTerm.id} readonly={readonly} />
      )}
      {selectedTerm && activeTab === "departments" && (
        <DepartmentsRoomsTab termId={selectedTerm.id} readonly={readonly} />
      )}
      {selectedTerm && activeTab === "teachers" && (
        <TeachersTab
          termId={selectedTerm.id}
          versions={versions}
          selectedVersionId={selectedVersion?.id ?? null}
          readonly={readonly}
        />
      )}
      {selectedTerm && activeTab === "classes" && (
        <ClassesSubjectsTab termId={selectedTerm.id} readonly={readonly} />
      )}
      {selectedTerm && activeTab === "assignments" && (
        <AssignmentsTab
          termId={selectedTerm.id}
          selectedVersion={selectedVersion}
          readonly={readonly}
        />
      )}
      {activeTab === "imports" && (
        <ImportCenterTab
          termId={selectedTerm?.id ?? null}
          readonly={readonly}
          onRefreshAll={onRefreshAll}
        />
      )}
    </div>
  );
}
