import { investigationStorage } from '../../lib/investigation-storage';
import { useEffect, useState } from 'react';
import { importInvestigation } from '../../lib/investigation-import';
import { downloadReportPDF } from '../../lib/pdf-download';
import { useWords } from './ResearchTools';
export default function Investigations({ capture, restore }: { capture: () => any; restore: (data: any) => void }) {
  const [exporting, setExporting] = useState('');
  const w = useWords(),
    [rows, setRows] = useState<any[]>([]),
    [name, setName] = useState(''),
    [notes, setNotes] = useState(''),
    [error, setError] = useState('');
  useEffect(() => {
    try {
      const saved = JSON.parse(investigationStorage.getItem('blockradia-investigations') || '[]');
      if (Array.isArray(saved)) setRows(saved);
    } catch {}
  }, []);
  function save(next: any[]) {
    try {
      investigationStorage.setItem('blockradia-investigations', JSON.stringify(next));
      setRows(next);
      setError('');
    } catch {
      setError(w('Хранилище заполнено. Экспортируйте или удалите старые проекты.'));
    }
  }
  function download(row: any) {
    const a = document.createElement('a'),
      url = URL.createObjectURL(new Blob([JSON.stringify(row, null, 2)], { type: 'application/json' }));
    a.href = url;
    a.download = 'blockradia-investigation.json';
    a.click();
    URL.revokeObjectURL(url);
  }
  async function downloadPDF(row: any) {
    setExporting(row.id);
    setError('');
    try {
      await downloadReportPDF('investigation', row, 'blockradia-investigation.pdf');
    } catch {
      setError(w('Не удалось создать PDF. Повторите попытку.'));
    } finally {
      setExporting('');
    }
  }
  async function load(file: File) {
    try {
      if (file.size > 4 * 1024 * 1024) throw new Error('File too large');
      const project = importInvestigation(await file.text(), crypto.randomUUID());
      save([project, ...rows].slice(0, 30));
    } catch {
      setError(w('Некорректный JSON расследования (до 4 МБ).'));
    }
  }
  return (
    <details className="research-panel">
      <summary>
        {w('Сохранённые расследования')} · {rows.length}
      </summary>
      <label>
        {w('Импортировать JSON расследования')}
        <input
          type="file"
          accept=".json,application/json"
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = '';
            if (file) void load(file);
          }}
        />
      </label>
      <label>
        {w('Название проекта')}
        <input value={name} maxLength={100} onChange={(e) => setName(e.target.value)} />
      </label>
      <label>
        {w('Заметки')}
        <textarea value={notes} maxLength={10000} onChange={(e) => setNotes(e.target.value)} />
      </label>
      <button
        disabled={!name.trim()}
        onClick={() => {
          const data = capture();
          save(
            [
              { id: crypto.randomUUID(), name: name.trim(), notes, at: new Date().toISOString(), ...data },
              ...rows,
            ].slice(0, 30),
          );
        }}
      >
        {w('Сохранить граф и заметки')}
      </button>
      <p>{w('Сохраняется локально: позиции узлов, переводы и никнеймы. Проект открывается как сохранённый снимок.')}</p>
      {error && <p role="alert">{error}</p>}
      {rows.map((row) => (
        <div className="research-row" key={row.id}>
          <span>
            {row.name} · {row.network} · {new Date(row.at).toLocaleString()}
          </span>
          <button
            onClick={() => {
              restore(row);
              setName(row.name);
              setNotes(row.notes || '');
            }}
          >
            {w('Открыть')}
          </button>
          <button disabled={exporting === row.id} onClick={() => downloadPDF(row)}>
            PDF
          </button>
          <button onClick={() => download(row)}>JSON</button>
          <button onClick={() => save(rows.filter((r) => r.id !== row.id))}>{w('Удалить')}</button>
        </div>
      ))}
    </details>
  );
}
