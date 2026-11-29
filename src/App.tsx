import { Loader2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { db, useDexieLiveQuery } from './db/database';
import { ensureSampleNotebook } from './db/seed';
import { BookshelfScreen } from './features/bookshelf/BookshelfScreen';
import { NotebookScreen } from './features/notebook/NotebookScreen';
import type { Folder, Notebook, NotebookPage } from './types';

export default function App() {
  const [isReady, setIsReady] = useState(false);
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [openedNotebookId, setOpenedNotebookId] = useState<string | null>(null);

  useEffect(() => {
    ensureSampleNotebook()
      .catch((err) => console.error('[Seed Error]', err))
      .finally(() => setIsReady(true));
  }, []);

  const folders = useDexieLiveQuery<Folder[]>(
    () => db.folders.toArray(),
    [isReady],
    [],
  );

  const notebooks = useDexieLiveQuery<Notebook[]>(
    () => db.notebooks.toArray(),
    [isReady],
    [],
  );

  const pages = useDexieLiveQuery<NotebookPage[]>(
    () => db.pages.toArray(),
    [isReady],
    [],
  );

  const openedNotebook = useMemo(
    () => notebooks.find((n) => n.id === openedNotebookId) ?? null,
    [notebooks, openedNotebookId],
  );

  if (!isReady) {
    return (
      <div className="min-h-screen bg-[#f6f7f9] flex items-center justify-center text-slate-400 text-sm gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-sky-500" />
        <span>読み込み中…</span>
      </div>
    );
  }

  // 画面2：ノート画面
  if (openedNotebook) {
    return (
      <NotebookScreen
        notebook={openedNotebook}
        onBackToBookshelf={() => setOpenedNotebookId(null)}
      />
    );
  }

  // 画面1：本棚（ホーム）画面
  return (
    <BookshelfScreen
      folders={folders}
      notebooks={notebooks}
      pages={pages}
      currentFolderId={currentFolderId}
      onChangeFolder={setCurrentFolderId}
      onOpenNotebook={setOpenedNotebookId}
    />
  );
}
