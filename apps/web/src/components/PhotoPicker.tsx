'use client';

import { useEffect, useRef, useState } from 'react';
import { ACCEPT } from '~/lib/upload';

export interface Picked {
  key: string;
  file: File;
  url: string;
  /** The sentence for a failed upload. */
  error?: string;
}

/** Pictures chosen on this device, waiting to be sent. */
export function usePicked() {
  const [picked, setPicked] = useState<Picked[]>([]);
  // Previews hold the files in memory until let go: do that for what is left when the form goes away.
  const latest = useRef(picked);
  useEffect(() => {
    latest.current = picked;
  }, [picked]);
  useEffect(() => () => latest.current.forEach((p) => URL.revokeObjectURL(p.url)), []);
  const add = (files: FileList | null, room: number) => {
    const more = [...(files ?? [])].slice(0, room).map((file) => ({ key: crypto.randomUUID(), file, url: URL.createObjectURL(file) }));
    setPicked((now) => [...now, ...more]);
  };
  const remove = (key: string) =>
    setPicked((now) =>
      now.filter((p) => {
        if (p.key === key) URL.revokeObjectURL(p.url);
        return p.key !== key;
      }),
    );
  const fail = (key: string, error: string) => setPicked((now) => now.map((p) => (p.key === key ? { ...p, error } : p)));
  return { picked, add, remove, fail };
}

export function PhotoPicker({
  picked,
  room,
  disabled,
  onAdd,
  onRemove,
  words,
}: {
  picked: Picked[];
  /** How many more fit. */
  room: number;
  disabled: boolean;
  onAdd: (files: FileList | null) => void;
  onRemove: (key: string) => void;
  words: { label: string; hint: string; remove: string };
}) {
  return (
    <div className="stack-sm">
      {picked.length ? (
        <ul className="picked">
          {picked.map((p, i) => (
            <li key={p.key}>
              <img src={p.url} alt={String(i + 1)} />
              {p.error ? <span role="alert">{p.error}</span> : null}
              <button type="button" className="link-btn" onClick={() => onRemove(p.key)} disabled={disabled}>
                {words.remove}
                <span className="sr"> {i + 1}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {room > 0 ? (
        // The browser's own button speaks the browser's language: the label stands in for it.
        <div className="file">
          <input
            id="photos"
            type="file"
            accept={ACCEPT}
            multiple
            disabled={disabled}
            onChange={(e) => {
              onAdd(e.target.files);
              e.target.value = '';
            }}
          />
          <label className="btn second slim" htmlFor="photos">
            {words.label}
          </label>
        </div>
      ) : null}
      <p className="small quiet">{words.hint}</p>
    </div>
  );
}
