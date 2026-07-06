'use client';
import { useState } from 'react';

export function IllustrationOverlay({ chunkId }: { chunkId: string }) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function reveal() {
    setLoading(true);
    const res = await fetch(`/api/illustrations/${chunkId}`);
    if (res.ok) {
      const { imageUrl } = await res.json();
      setImageUrl(imageUrl);
    }
    setLoading(false);
  }

  return (
    <div>
      {!imageUrl && (
        <button onClick={reveal} disabled={loading} className="mt-4 text-sm text-blue-600 underline">
          {loading ? 'Loading…' : 'Illustrate this scene'}
        </button>
      )}
      {imageUrl && (
        <img src={imageUrl} alt="Scene illustration" className="mt-4 rounded shadow transition-opacity duration-300 opacity-100" />
      )}
    </div>
  );
}
