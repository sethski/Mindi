// =============================================================================
// MINDI — useBrainGraph Hook (MongoDB version)
// Brain nodes live in MongoDB. Polls /api/nodes every 5s.
// Detects new node IDs for proactivity scan trigger.
// IndexedDB still holds embeddings (local only).
// =============================================================================
'use client';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '../app/auth/useAuth';
import type { BrainNode } from '@shared/types/node';

const POLL_MS = 5_000;
const IDB_NAME = 'mindi_brain';

export function useBrainGraph(uid: string | null, onNewNodes?: (ids: string[]) => void) {
  const { user } = useAuth();
  const [nodes, setNodes]     = useState<BrainNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState<string | null>(null);
  const idbRef   = useRef<IDBDatabase | null>(null);
  const prevIds  = useRef<Set<string>>(new Set());
  const pollRef  = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    const r = indexedDB.open(IDB_NAME, 1);
    r.onupgradeneeded = e => {
      const db = (e.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains('vectors'))  db.createObjectStore('vectors',  { keyPath: 'chunkHash' });
      if (!db.objectStoreNames.contains('hashes'))   db.createObjectStore('hashes',   { keyPath: 'hash' });
    };
    r.onsuccess = e => { idbRef.current = (e.target as IDBOpenDBRequest).result; };
  }, []);

  const fetchNodes = useCallback(async () => {
    if (!user) return;
    try {
      const tok = await user.getIdToken();
      const res = await fetch('/api/nodes', { headers: { Authorization: `Bearer ${tok}` } });
      if (!res.ok) throw new Error(`/api/nodes ${res.status}`);
      const data: BrainNode[] = await res.json();

      const newIds = data.map(n => n.id).filter(id => !prevIds.current.has(id));
      prevIds.current = new Set(data.map(n => n.id));
      setNodes(data);
      setLoading(false);
      if (newIds.length > 0 && onNewNodes) onNewNodes(newIds);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load brain');
      setLoading(false);
    }
  }, [user, onNewNodes]);

  useEffect(() => {
    if (!uid || !user) { setLoading(false); return; }
    fetchNodes();
    pollRef.current = setInterval(fetchNodes, POLL_MS);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [uid, fetchNodes]);

  const connectNodes = useCallback(async (sourceId: string, targetId: string) => {
    if (!user) return;
    const tok = await user.getIdToken();
    await fetch('/api/nodes/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
      body: JSON.stringify({ sourceId, targetId }),
    });
    fetchNodes();
  }, [user, fetchNodes]);

  const archiveNode = useCallback(async (nodeId: string) => {
    if (!user) return;
    const tok = await user.getIdToken();
    await fetch(`/api/nodes/${nodeId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
      body: JSON.stringify({ isArchived: true }),
    });
    fetchNodes();
  }, [user, fetchNodes]);

  const storeEmbedding = useCallback(async (hash: string, emb: number[], nodeId: string) => {
    if (!idbRef.current) return;
    const tx = idbRef.current.transaction(['vectors','hashes'], 'readwrite');
    tx.objectStore('vectors').put({ chunkHash: hash, embedding: emb, nodeId, storedAt: Date.now() });
    tx.objectStore('hashes').put({ hash });
  }, []);

  const getExistingHashes = useCallback(async (): Promise<Set<string>> => {
    if (!idbRef.current) return new Set();
    return new Promise(resolve => {
      const tx = idbRef.current!.transaction('hashes', 'readonly');
      const r2 = tx.objectStore('hashes').getAllKeys();
      r2.onsuccess = () => resolve(new Set(r2.result as string[]));
      r2.onerror   = () => resolve(new Set());
    });
  }, []);

  return { nodes, loading, error, connectNodes, archiveNode, storeEmbedding, getExistingHashes, refetch: fetchNodes };
}
