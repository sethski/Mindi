// MINDI — useIngest Hook (MongoDB version)
// Jobs stored in MongoDB. Polls /api/ingest/{jobId} every 2s for updates.
'use client';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '../auth/useAuth';
import { clientPiiScan } from '../lib/trust';
import type { IngestJob } from '@shared/types/node';

export function useIngest(uid: string | null) {
  const { user } = useAuth();
  const [jobs, setJobs]           = useState<IngestJob[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError]         = useState<string | null>(null);
  const timers = useRef<Record<string, NodeJS.Timeout>>({});

  useEffect(() => () => Object.values(timers.current).forEach(clearInterval), []);

  const pollJob = useCallback(async (jobId: string) => {
    if (!user) return;
    const tok = await user.getIdToken();
    const tick = setInterval(async () => {
      try {
        const res = await fetch(`/api/ingest/${jobId}`, { headers: { Authorization: `Bearer ${tok}` } });
        if (!res.ok) { clearInterval(tick); return; }
        const job: IngestJob = await res.json();
        setJobs(prev => {
          const idx = prev.findIndex(j => j.id === jobId);
          return idx >= 0 ? prev.map(j => j.id === jobId ? job : j) : [...prev, job];
        });
        if (job.status === 'complete' || job.status === 'failed') { clearInterval(tick); delete timers.current[jobId]; }
      } catch { clearInterval(tick); }
    }, 2_000);
    timers.current[jobId] = tick;
  }, [user]);

  const ingestFile = useCallback(async (file: File) => {
    if (!user) return;
    setUploading(true); setError(null);
    try {
      const text = await new Promise<string>((res, rej) => {
        const r = new FileReader();
        r.onload = e => res(e.target?.result as string);
        r.onerror = () => rej(new Error('Read failed'));
        r.readAsText(file, 'utf-8');
      });
      const { redactedText, fieldsRemoved } = clientPiiScan(text);
      const tok = await user.getIdToken();
      const apiRes = await fetch('/api/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
        body: JSON.stringify({ text: redactedText, fileName: file.name, fileType: file.type, fileSize: file.size, piiFieldsRemovedByClient: fieldsRemoved }),
      });
      if (!apiRes.ok) throw new Error(`Ingest failed: ${apiRes.statusText}`);
      const { jobId } = await apiRes.json();
      setJobs(prev => [...prev, { id: jobId, userId: uid ?? '', fileName: file.name, fileType: file.type, fileSize: file.size, status: 'queued', progress: 0, nodesCreated: 0, piiRedacted: false, createdAt: new Date() }]);
      await pollJob(jobId);
      return { jobId, piiFieldsRemovedByClient: fieldsRemoved };
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Upload failed';
      setError(msg); throw e;
    } finally { setUploading(false); }
  }, [user, uid, pollJob]);

  return {
    jobs,
    activeJobs: jobs.filter(j => ['queued','chunking','embedding','fingerprinting'].includes(j.status)),
    recentDone: jobs.filter(j => j.status === 'complete').slice(0, 3),
    uploading, error, ingestFile,
  };
}
