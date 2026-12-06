export function formatDateTr(isoDate: string | null | undefined): string {
  if (!isoDate) return "—";
  const parts = isoDate.split("T")[0].split("-");
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
}

export const WEEKDAYS_TR = [
  { index: 0, short: "Pzt", label: "Pazartesi" },
  { index: 1, short: "Sal", label: "Salı" },
  { index: 2, short: "Çar", label: "Çarşamba" },
  { index: 3, short: "Per", label: "Perşembe" },
  { index: 4, short: "Cum", label: "Cuma" },
];
