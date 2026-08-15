import { useEffect, useState } from 'react';
import { api } from '../api';
import { SettingsResponse } from '../types';

/**
 * Lets the user configure the AI provider used by "Update Plan" / "Plan Today".
 * The API key is only ever written to the server; the server returns only a
 * masked hint, so the full key never reaches the browser.
 */
export function ApiSettingsPanel() {
  const [settings, setSettings] = useState<SettingsResponse | null>(null);
  const [baseUrl, setBaseUrl] = useState('');
  const [model, setModel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getSettings()
      .then((s) => {
        setSettings(s);
        setBaseUrl(s.baseUrl);
        setModel(s.model);
      })
      .catch((e) => setError((e as Error).message));
  }, []);

  const showSaved = () => {
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const patch: { apiKey?: string; baseUrl: string; model: string } = {
        baseUrl: baseUrl.trim(),
        model: model.trim(),
      };
      const key = apiKey.trim();
      // An empty key field means "keep the current key" (server-side behavior).
      if (key) patch.apiKey = key;
      const updated = await api.putSettings(patch);
      setSettings(updated);
      setApiKey('');
      showSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const removeKey = async () => {
    setBusy(true);
    setError(null);
    try {
      const updated = await api.putSettings({ apiKey: null });
      setSettings(updated);
      showSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card" id="settings-card">
      <div className="card-head">
        <h2>API Settings</h2>
        <span className="hint">Used by the AI planner</span>
      </div>
      <div className="context-fields">
        <label className="field">
          <span>Base URL</span>
          <input
            className="input"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder="https://api.openai.com/v1"
            spellCheck={false}
          />
        </label>
        <label className="field">
          <span>Model ID</span>
          <input
            className="input"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            placeholder="gpt-4o-mini"
            spellCheck={false}
          />
        </label>
        <label className="field">
          <span>API key</span>
          <input
            className="input"
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            autoComplete="off"
            placeholder={settings?.apiKeySet ? 'Leave blank to keep current key' : 'Enter your API key'}
          />
        </label>
      </div>
      {settings?.apiKeySet && (
        <p className="key-hint">
          Key saved: <code>{settings.apiKeyMasked}</code>{' '}
          <button type="button" className="textlink" onClick={removeKey} disabled={busy}>
            Remove
          </button>
        </p>
      )}
      <div className="card-actions">
        <button type="button" className="btn primary" onClick={save} disabled={busy}>
          {saved ? 'Saved' : 'Save settings'}
        </button>
      </div>
      {error && <p className="error">{error}</p>}
    </section>
  );
}
