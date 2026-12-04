import { X } from 'lucide-react';
import { useI18n } from '../../lib/i18n';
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
  const { language } = useI18n();
  return (
    <div
      className="workspace-tabs"
      role="group"
      aria-label={language === 'ru' ? 'Открытые кошельки' : language === 'zh' ? '已打开的钱包' : 'Open wallets'}
    >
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
              aria-label={
                (language === 'ru' ? 'Закрыть вкладку ' : language === 'zh' ? '关闭标签 ' : 'Close tab ') +
                row.result.query
              }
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
