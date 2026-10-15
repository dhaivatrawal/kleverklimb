import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Workspace } from "./types";
import { api } from "./api/client";

interface Ctx {
  workspace: Workspace | null;
  setWorkspaceId: (id: number) => void;
  clear: () => void;
  loading: boolean;
}

const WorkspaceCtx = createContext<Ctx>({
  workspace: null,
  setWorkspaceId: () => {},
  clear: () => {},
  loading: false,
});

const KEY = "kk_workspace_id";

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [loading, setLoading] = useState(false);

  function setWorkspaceId(id: number) {
    localStorage.setItem(KEY, String(id));
    setLoading(true);
    api
      .getWorkspace(id)
      .then(setWorkspace)
      .finally(() => setLoading(false));
  }

  function clear() {
    localStorage.removeItem(KEY);
    setWorkspace(null);
  }

  useEffect(() => {
    const saved = localStorage.getItem(KEY);
    if (saved) setWorkspaceId(Number(saved));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <WorkspaceCtx.Provider value={{ workspace, setWorkspaceId, clear, loading }}>
      {children}
    </WorkspaceCtx.Provider>
  );
}

export const useWorkspace = () => useContext(WorkspaceCtx);
