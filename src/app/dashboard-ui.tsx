import type { ReactNode } from "react";
import { Search } from "lucide-react";

export const secondaryButton = "border-line bg-panel text-ink hover:bg-ink/5";
export const formGrid =
  "mt-5 grid grid-cols-2 items-end gap-4 max-[370px]:grid-cols-1 [&_button]:justify-self-start";
export const sectionTools = "flex flex-wrap items-center justify-between gap-3 p-4";

export function SearchField({
  label,
  placeholder,
  value,
  onChange,
}: {
  label: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="relative flex min-w-0 items-center max-md:w-full">
      <Search className="pointer-events-none absolute left-3 text-muted" size={15} />
      <input
        className="pl-9 text-[13px]"
        type="search"
        aria-label={label}
        placeholder={placeholder ?? label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

export function DataTable({ children }: { children: ReactNode }) {
  return (
    <div className="max-h-[70vh] overflow-auto">
      <table className="w-full text-left max-md:block">{children}</table>
    </div>
  );
}
