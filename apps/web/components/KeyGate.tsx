'use client';

import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { UNAUTHORIZED_EVENT, getApiKey, setApiKey } from '@/lib/client/api';

/** Hiện màn hình nhập API key khi chưa có key hoặc khi API trả 401. */
export function KeyGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<'checking' | 'need' | 'ok'>('checking');
  const [wrong, setWrong] = useState(false);
  const [value, setValue] = useState('');

  useEffect(() => {
    setState(getApiKey() ? 'ok' : 'need');
    // Chỉ phát sinh khi đã có key mà API trả 401 (key sai hoặc đã đổi).
    const onUnauthorized = () => {
      setWrong(true);
      setValue('');
      setState('need');
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, []);

  if (state === 'checking') return null;
  if (state === 'ok') return <>{children}</>;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const k = value.trim();
    if (!k) return;
    setApiKey(k);
    setWrong(false);
    setState('ok');
  };

  return (
    <main className="page narrow">
      <h1>YT Phụ đề Việt</h1>
      <form onSubmit={submit} className="key-form">
        <label htmlFor="api-key">Nhập API key</label>
        <input
          id="api-key"
          type="password"
          autoComplete="off"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoFocus
        />
        {wrong && <p className="error">API key không đúng hoặc đã thay đổi. Vui lòng nhập lại.</p>}
        <button type="submit">Lưu</button>
      </form>
    </main>
  );
}
