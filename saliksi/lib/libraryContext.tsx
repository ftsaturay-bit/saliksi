"use client";

import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import {
  Folder,
  SavedArticle,
  Notebook,
  VaultFile,
  getStoredFolders,
  saveStoredFolders,
} from "./libraryStore";

interface LibraryContextType {
  folders: Folder[];
  activeFolderId: string | null;
  setActiveFolderId: (id: string | null) => void;
  addFolder: (name: string) => string;
  renameAFolder: (id: string, name: string) => void;
  deleteAFolder: (id: string) => void;
  removeArticle: (folderId: string, articleId: string) => void;
  saveArticle: (folderId: string, article: Omit<SavedArticle, "savedAt">) => void;
  editArticle: (folderId: string, articleId: string, updates: Partial<SavedArticle>) => void;
  addNotebook: (folderId: string, name: string) => string;
  editNotebook: (folderId: string, notebookId: string, updates: Partial<Notebook>) => void;
  removeNotebook: (folderId: string, notebookId: string) => void;
  addToVault: (folderId: string, item: Omit<VaultFile, "addedAt">) => void;
  removeFromVault: (folderId: string, itemId: string) => void;
  // Put back something that was just deleted, at its old position (used by Undo).
  restoreFolder: (folder: Folder, index: number) => void;
  restoreArticle: (folderId: string, article: SavedArticle, index: number) => void;
  restoreNotebook: (folderId: string, notebook: Notebook, index: number) => void;
  restoreVaultItem: (folderId: string, item: VaultFile, index: number) => void;
}

function insertAt<T>(list: T[], item: T, index: number): T[] {
  const next = [...list];
  next.splice(Math.min(Math.max(index, 0), next.length), 0, item);
  return next;
}

const LibraryContext = createContext<LibraryContextType | undefined>(undefined);

export function LibraryProvider({ children }: { children: React.ReactNode }) {
  const [folders, setFolders] = useState<Folder[]>([]);
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  // True once the saved library has been read. Until then, never save, or the empty
  // starting list would overwrite the student's real data.
  const [loaded, setLoaded] = useState(false);

  // Initial load
  useEffect(() => {
    const stored = getStoredFolders();
    if (stored && stored.length > 0) {
      setFolders(stored);
      setActiveFolderId(stored[0].id);
    }
    setLoaded(true);
  }, []);

  // Save on change, including an empty list after the last folder is deleted.
  useEffect(() => {
    if (loaded) {
      saveStoredFolders(folders);
    }
  }, [folders, loaded]);

  const addFolder = (name: string) => {
    const newFolder: Folder = {
      id: `folder_${Date.now()}_${Math.random().toString(36).slice(2)}`,
      name,
      articles: [],
      notebooks: [],
      vault: [],
      createdAt: Date.now(),
    };
    setFolders((prev) => [...prev, newFolder]);
    setActiveFolderId(newFolder.id);
    return newFolder.id;
  };

  const renameAFolder = (id: string, name: string) => {
    setFolders((prev) =>
      prev.map((f) => (f.id === id ? { ...f, name } : f))
    );
  };

  const deleteAFolder = (id: string) => {
    setFolders((prev) => prev.filter((f) => f.id !== id));
    if (activeFolderId === id) {
      setActiveFolderId(null);
    }
  };

  const removeArticle = (folderId: string, articleId: string) => {
    setFolders((prev) =>
      prev.map((f) =>
        f.id === folderId
          ? { ...f, articles: f.articles.filter((a) => a.id !== articleId) }
          : f
      )
    );
  };

  const saveArticle = (folderId: string, article: Omit<SavedArticle, "savedAt">) => {
    setFolders((prev) =>
      prev.map((f) =>
        f.id === folderId
          ? {
              ...f,
              articles: [
                ...f.articles,
                { ...article, savedAt: Date.now() },
              ],
            }
          : f
      )
    );
  };

  const editArticle = (folderId: string, articleId: string, updates: Partial<SavedArticle>) => {
    setFolders((prev) =>
      prev.map((f) =>
        f.id === folderId
          ? {
              ...f,
              articles: f.articles.map((a) =>
                a.id === articleId ? { ...a, ...updates } : a
              ),
            }
          : f
      )
    );
  };

  const addNotebook = (folderId: string, name: string) => {
    const id = `nb_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const newNotebook: Notebook = {
      id,
      name,
      content: "",
      updatedAt: Date.now(),
      createdAt: Date.now(),
    };
    setFolders((prev) =>
      prev.map((f) =>
        f.id === folderId
          ? { ...f, notebooks: [newNotebook, ...f.notebooks] }
          : f
      )
    );
    return id;
  };

  const editNotebook = (folderId: string, notebookId: string, updates: Partial<Notebook>) => {
    setFolders((prev) =>
      prev.map((f) =>
        f.id === folderId
          ? {
              ...f,
              notebooks: f.notebooks.map((nb) =>
                nb.id === notebookId ? { ...nb, ...updates, updatedAt: Date.now() } : nb
              ),
            }
          : f
      )
    );
  };

  const removeNotebook = (folderId: string, notebookId: string) => {
    setFolders((prev) =>
      prev.map((f) =>
        f.id === folderId
          ? { ...f, notebooks: f.notebooks.filter((nb) => nb.id !== notebookId) }
          : f
      )
    );
  };

  const addToVault = (folderId: string, item: Omit<VaultFile, "addedAt">) => {
    setFolders((prev) =>
      prev.map((f) =>
        f.id === folderId
          ? {
              ...f,
              vault: [...(f.vault || []), { ...item, addedAt: Date.now() }],
            }
          : f
      )
    );
  };

  const removeFromVault = (folderId: string, itemId: string) => {
    setFolders((prev) =>
      prev.map((f) =>
        f.id === folderId
          ? { ...f, vault: (f.vault || []).filter((v) => v.id !== itemId) }
          : f
      )
    );
  };

  const restoreFolder = (folder: Folder, index: number) => {
    setFolders((prev) => (prev.some((f) => f.id === folder.id) ? prev : insertAt(prev, folder, index)));
    setActiveFolderId(folder.id);
  };

  const restoreArticle = (folderId: string, article: SavedArticle, index: number) => {
    setFolders((prev) =>
      prev.map((f) =>
        f.id === folderId && !f.articles.some((a) => a.id === article.id)
          ? { ...f, articles: insertAt(f.articles, article, index) }
          : f
      )
    );
  };

  const restoreNotebook = (folderId: string, notebook: Notebook, index: number) => {
    setFolders((prev) =>
      prev.map((f) =>
        f.id === folderId && !f.notebooks.some((nb) => nb.id === notebook.id)
          ? { ...f, notebooks: insertAt(f.notebooks, notebook, index) }
          : f
      )
    );
  };

  const restoreVaultItem = (folderId: string, item: VaultFile, index: number) => {
    setFolders((prev) =>
      prev.map((f) =>
        f.id === folderId && !(f.vault || []).some((v) => v.id === item.id)
          ? { ...f, vault: insertAt(f.vault || [], item, index) }
          : f
      )
    );
  };

  return (
    <LibraryContext.Provider
      value={{
        folders,
        activeFolderId,
        setActiveFolderId,
        addFolder,
        renameAFolder,
        deleteAFolder,
        removeArticle,
        saveArticle,
        editArticle,
        addNotebook,
        editNotebook,
        removeNotebook,
        addToVault,
        removeFromVault,
        restoreFolder,
        restoreArticle,
        restoreNotebook,
        restoreVaultItem,
      }}
    >
      {children}
    </LibraryContext.Provider>
  );
}

export function useLibrary() {
  const context = useContext(LibraryContext);
  if (context === undefined) {
    throw new Error("useLibrary must be used within a LibraryProvider");
  }
  return context;
}
