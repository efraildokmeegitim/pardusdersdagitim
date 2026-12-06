import { useState } from "react";
import type { AcademicTerm, ProgramVersion } from "../types/definitions";
import { TermsTab } from "../components/definitions/TermsTab";
import { SchoolTab } from "../components/definitions/SchoolTab";
import { DepartmentsRoomsTab } from "../components/definitions/DepartmentsRoomsTab";
import { TeachersTab } from "../components/definitions/TeachersTab";
import { ClassesSubjectsTab } from "../components/definitions/ClassesSubjectsTab";
import { AssignmentsTab } from "../components/definitions/AssignmentsTab";

type TabKey =
  | "terms"
  | "school"
  | "departments"
  | "teachers"
  | "classes"
  | "assignments";

const TABS: { key: TabKey; label: string }[] = [
  { key: "terms", label: "Dönem & Program Sürümleri" },
  { key: "school", label: "Okul, Zil & Tatil" },
  { key: "departments", label: "Alanlar & Atölyeler" },
  { key: "teachers", label: "Öğretmenler" },
  { key: "classes", label: "Sınıflar & Dersler" },
  { key: "assignments", label: "Ders Atamaları (Grup)" },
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
  const readonly = selectedTerm?.is_readonly ?? false;

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <div>
        <h1 className="text-2xl font-display font-bold tracking-tight">
          Temel Tanımlamalar
        </h1>
        <p className="text-sm text-[var(--text-secondary)] mt-0.5">
          Dönem arşivi, çoklu program sürümleri, okul zil saatleri, öğretmen ve
          MTAL atölye tanımları
        </p>
      </div>

      <div className="flex flex-wrap gap-1.5 border-b border-[var(--border-subtle)] pb-2">
        {TABS.map((tab) => {
          const disabled = tab.key !== "terms" && !selectedTerm;
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              disabled={disabled}
              onClick={() => setActiveTab(tab.key)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 ${
                isActive
                  ? "bg-[var(--accent)] text-white"
                  : "bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] hover:bg-[var(--bg-surface-muted)]"
              }`}
            >
              {tab.label}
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
    </div>
  );
}
