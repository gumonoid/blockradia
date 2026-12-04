import { useEffect, useRef, useState } from 'react';
export function useWorkspace({
  network,
  result,
  restoreProject,
  clearResult,
}: {
  network: string;
  result: any;
  restoreProject: (project: any) => void;
  clearResult: () => void;
}) {
  const [workspaceTabs, setWorkspaceTabs] = useState<any[]>([]);
  const graphSnapshots = useRef<Record<string, any>>({});
  useEffect(() => {
    if (result?.kind !== 'address') return;
    const id = result.workspaceId || network + ':' + result.query;
    setWorkspaceTabs((old) => {
      const row = { id, network, result };
      return old.some((t) => t.id === id) ? old.map((t) => (t.id === id ? row : t)) : [...old, row].slice(-8);
    });
  }, [network, result]);
  function openWorkspaceTab(row: any) {
    const snapshot = graphSnapshots.current[row.id] || row.result.graphSnapshot || {};
    restoreProject({
      ...snapshot,
      network: row.network,
      root: row.result.query,
      bundle: row.result,
      names: row.result.graphSnapshot?.names,
      workspaceId: row.id,
    });
  }
  function closeWorkspaceTab(id: string) {
    const remaining = workspaceTabs.filter((t) => t.id !== id);
    setWorkspaceTabs(remaining);
    delete graphSnapshots.current[id];
    if (result?.kind === 'address' && (result.workspaceId || network + ':' + result.query) === id) {
      if (remaining.length) openWorkspaceTab(remaining.at(-1));
      else clearResult();
    }
  }
  return { workspaceTabs, graphSnapshots, openWorkspaceTab, closeWorkspaceTab };
}
