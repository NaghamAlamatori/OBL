import * as React from "react";

export interface SidebarStaffLegendItem {
  id: string;
  full_name: string;
  calendar_color: string;
  is_active: boolean;
}

interface ShellContextValue {
  staffLegend: SidebarStaffLegendItem[];
  setStaffLegend: (items: SidebarStaffLegendItem[]) => void;
}

const ShellContext = React.createContext<ShellContextValue>({
  staffLegend: [],
  setStaffLegend: () => {},
});

export function ShellProvider({ children }: { children: React.ReactNode }) {
  const [staffLegend, setStaffLegend] = React.useState<SidebarStaffLegendItem[]>(
    []
  );

  const value = React.useMemo(
    () => ({ staffLegend, setStaffLegend }),
    [staffLegend]
  );

  return (
    <ShellContext.Provider value={value}>{children}</ShellContext.Provider>
  );
}

export function useShellContext() {
  return React.useContext(ShellContext);
}
