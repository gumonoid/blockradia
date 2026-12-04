import { X } from 'lucide-react';
import { useI18n, t as translate } from '../../lib/i18n';
import { aliasKey } from './WalletGraph';
import { chains } from './chains';
import { short } from './format';
export default function WorkspaceTabs({
  workspaceTabs,
  activeId,
  names,
  openWorkspaceTab,
  closeWorkspaceTab,
}: {
  workspaceTabs: any[];
  activeId: string;
  names: Record<string, string>;
  openWorkspaceTab: (row: any) => void;
  closeWorkspaceTab: (id: string) => void;
}) {
  useI18n();
  return (
    <div className="workspace-tabs" role="group" aria-label={translate('Открытые кошельки')}>
      {workspaceTabs.map((row) => {
        const c = chains.find((c) => c.id === row.network);
        return (
          <div key={row.id} className={activeId === row.id ? 'active' : ''}>
            <button onClick={() => openWorkspaceTab(row)} title={row.result.query}>
              <span className="tab-coin" style={{ color: c?.color }}>
                {c?.icon}
              </span>
              {row.result.workspaceName || names[aliasKey(row.network, row.result.query)] || short(row.result.query)}
            </button>
            <button
              aria-label={translate('Закрыть вкладку ') + row.result.query}
              onClick={() => closeWorkspaceTab(row.id)}
            >
              <X size={12} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
