'use client';

import React, { FC, useCallback, useEffect, useMemo, useState } from 'react';
import useSWR from 'swr';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { Button } from '@gitroom/react/form/button';

interface AiProvider {
  baseURL: string;
  model: string;
  reasoningEffort: string;
  keySet: boolean;
  locked: string[];
}

type ProviderId = 'local' | 'github' | 'openai' | 'custom';

const PROVIDERS: Record<
  ProviderId,
  { baseURL: string; model: string; key?: string; thinking: string }
> = {
  // the computer running the app, seen from inside its container. Its
  // thinking models take a minute per answer unless thinking is off
  local: {
    baseURL: 'http://host.docker.internal:11434/v1',
    model: 'qwen3.6:35b',
    key: 'ollama',
    thinking: 'none',
  },
  github: {
    baseURL: 'https://models.github.ai/inference',
    model: '',
    thinking: '',
  },
  openai: { baseURL: '', model: 'gpt-6.2-sol', thinking: '' },
  custom: { baseURL: '', model: '', thinking: '' },
};

const providerOf = (baseURL: string): ProviderId =>
  !baseURL
    ? 'openai'
    : baseURL.includes('models.github.ai')
    ? 'github'
    : baseURL.includes(':11434')
    ? 'local'
    : 'custom';

export const useAiProvider = () => {
  const fetch = useFetch();
  const load = useCallback(async () => {
    return (await fetch('/settings/ai')).json();
  }, []);

  return useSWR<AiProvider>('ai-provider', load);
};

const inputClass =
  'h-[42px] bg-newBgColorInner px-[16px] outline-none border-newTableBorder border rounded-[8px] text-[14px] disabled:opacity-60';

export const AiProviderComponent: FC = () => {
  const t = useT();
  const fetch = useFetch();
  const toaster = useToaster();
  const { data, mutate } = useAiProvider();
  const [provider, setProvider] = useState<ProviderId>('local');
  const [baseURL, setBaseURL] = useState('');
  const [model, setModel] = useState('');
  const [thinking, setThinking] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [models, setModels] = useState<string[]>([]);
  const [busy, setBusy] = useState('');
  const [result, setResult] = useState('');

  useEffect(() => {
    if (data) {
      setProvider(providerOf(data.baseURL));
      setBaseURL(data.baseURL);
      setModel(data.model);
      setThinking(data.reasoningEffort);
    }
  }, [data]);

  const saved = useMemo(() => providerOf(data?.baseURL || ''), [data]);
  const locked = !!data?.locked?.length;

  const choose = useCallback((value: ProviderId) => {
    setProvider(value);
    setBaseURL(PROVIDERS[value].baseURL);
    setModel(PROVIDERS[value].model);
    setThinking(PROVIDERS[value].thinking);
    setApiKey('');
    setModels([]);
    setResult('');
  }, []);

  const save = useCallback(async () => {
    // a token belongs to one provider: switching needs the new one
    const needsKey = provider === 'github' || provider === 'openai';
    if (needsKey && !apiKey && (saved !== provider || !data?.keySet)) {
      toaster.show(
        t('paste_your_key', 'Paste your key or token first'),
        'warning'
      );
      return;
    }

    setBusy('save');
    const response = await fetch('/settings/ai', {
      method: 'PUT',
      body: JSON.stringify({
        baseURL,
        model,
        reasoningEffort: thinking,
        apiKey: apiKey || PROVIDERS[provider].key || '',
      }),
    });
    setBusy('');
    if (!response.ok) {
      toaster.show(
        t(
          'ai_not_saved',
          'Not saved. Check the address, only an admin can change it'
        ),
        'warning'
      );
      return;
    }
    setApiKey('');
    mutate(await response.json());
    toaster.show(
      t('ai_saved', 'Saved. Press Test to check it answers'),
      'success'
    );
  }, [provider, baseURL, model, thinking, apiKey, saved, data]);

  const loadModels = useCallback(async () => {
    setBusy('models');
    const list = await (await fetch('/settings/ai/models')).json();
    setBusy('');
    setModels(list.models || []);
    if (!list.models?.length) {
      toaster.show(
        list.error ||
          t('no_models', 'No models found, save the provider first'),
        'warning'
      );
    }
  }, []);

  const test = useCallback(async () => {
    setBusy('test');
    setResult('');
    const answer = await (
      await fetch('/settings/ai/test', { method: 'POST' })
    ).json();
    setBusy('');
    setResult(
      answer.ok
        ? `${t('ai_answers', 'It works. The AI answered:')} ${answer.reply}`
        : `${t('ai_failed', 'It did not answer:')} ${answer.error}`
    );
  }, []);

  if (!data) {
    return <div className="animate-pulse">{t('loading', 'Loading...')}</div>;
  }

  return (
    <div className="flex flex-col gap-[20px] text-[14px] max-w-[640px]">
      <h3 className="text-[20px]">{t('ai_provider', 'AI provider')}</h3>
      <div>
        {t(
          'ai_provider_intro',
          'The AI that writes and rewrites posts, answers in the AI assistant and turns RSS items into posts. Change it at any time, it applies straight away.'
        )}
      </div>
      {locked && (
        <div className="rounded-[8px] border border-newTableBorder p-[12px]">
          {t(
            'ai_locked',
            'Some of these settings come from the server configuration and cannot be changed here.'
          )}
        </div>
      )}

      <div className="flex flex-col gap-[8px]">
        {(
          [
            [
              'local',
              t('ai_local', 'Free AI on this computer (Ollama)'),
              t(
                'ai_local_hint',
                'No cost and nothing leaves your computer. Slower than the paid services and needs the computer awake.'
              ),
            ],
            [
              'github',
              t(
                'ai_github',
                'Your GitHub Copilot subscription (GitHub Models)'
              ),
              t(
                'ai_github_hint',
                'Uses your GitHub account. Create a fine-grained personal access token at github.com/settings/personal-access-tokens with the Models permission set to Read, and paste it below. Never share it in a chat.'
              ),
            ],
            [
              'openai',
              t('ai_openai', 'OpenAI (paid)'),
              t('ai_openai_hint', 'Paste a key from platform.openai.com.'),
            ],
            [
              'custom',
              t('ai_custom', 'Another OpenAI-compatible service'),
              t('ai_custom_hint', 'Any service that speaks the OpenAI API.'),
            ],
          ] as [ProviderId, string, string][]
        ).map(([id, label, hint]) => (
          <label
            key={id}
            className="flex gap-[10px] items-start p-[12px] rounded-[8px] bg-newTableHeader cursor-pointer"
          >
            <input
              type="radio"
              className="mt-[4px]"
              checked={provider === id}
              disabled={locked}
              onChange={() => choose(id)}
            />
            <span className="flex flex-col gap-[2px]">
              <span className="font-[600]">{label}</span>
              <span className="text-[12px] opacity-80">{hint}</span>
            </span>
          </label>
        ))}
      </div>

      {(provider === 'local' || provider === 'custom') && (
        <label className="flex flex-col gap-[6px]">
          <span>{t('ai_address', 'Address')}</span>
          <input
            className={inputClass}
            value={baseURL}
            disabled={locked}
            placeholder="https://example.com/v1"
            onChange={(e) => setBaseURL(e.target.value)}
          />
        </label>
      )}

      {provider !== 'local' && (
        <label className="flex flex-col gap-[6px]">
          <span>
            {provider === 'github'
              ? t('github_token', 'GitHub personal access token')
              : t('api_key', 'API key')}
          </span>
          <input
            className={inputClass}
            type="password"
            autoComplete="off"
            value={apiKey}
            disabled={locked}
            placeholder={
              data.keySet && saved === provider
                ? t('saved_type_to_replace', 'Saved, type to replace it')
                : ''
            }
            onChange={(e) => setApiKey(e.target.value)}
          />
        </label>
      )}

      <div className="flex flex-col gap-[6px]">
        <span>{t('ai_model', 'Model')}</span>
        <div className="flex gap-[8px]">
          {models.length ? (
            <select
              className={`${inputClass} flex-1`}
              value={model}
              disabled={locked}
              onChange={(e) => setModel(e.target.value)}
            >
              {!models.includes(model) && (
                <option value={model}>{model}</option>
              )}
              {models.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          ) : (
            <input
              className={`${inputClass} flex-1`}
              value={model}
              disabled={locked}
              onChange={(e) => setModel(e.target.value)}
            />
          )}
          <Button
            secondary={true}
            loading={busy === 'models'}
            onClick={loadModels}
          >
            {t('load_models', 'Load models')}
          </Button>
        </div>
        <span className="text-[12px] opacity-80">
          {t(
            'load_models_hint',
            'Save first, then load the list of models your provider offers.'
          )}
        </span>
      </div>

      <label className="flex flex-col gap-[6px]">
        <span>{t('ai_thinking', 'Thinking before answering')}</span>
        <select
          className={inputClass}
          value={thinking}
          disabled={locked}
          onChange={(e) => setThinking(e.target.value)}
        >
          <option value="">{t('thinking_default', 'Model default')}</option>
          <option value="none">{t('thinking_off', 'Off (fastest)')}</option>
          <option value="low">{t('thinking_low', 'Low')}</option>
          <option value="medium">{t('thinking_medium', 'Medium')}</option>
          <option value="high">{t('thinking_high', 'High (slowest)')}</option>
        </select>
        <span className="text-[12px] opacity-80">
          {t(
            'ai_thinking_hint',
            'Some models think before they answer. On this computer, Off answers in a few seconds and thinking can take about a minute per answer. If the provider rejects the setting, choose Model default.'
          )}
        </span>
      </label>

      <div className="flex gap-[12px]">
        <Button loading={busy === 'save'} disabled={locked} onClick={save}>
          {t('save', 'Save')}
        </Button>
        <Button secondary={true} loading={busy === 'test'} onClick={test}>
          {t('test', 'Test')}
        </Button>
      </div>
      {!!result && (
        <div className="rounded-[8px] border border-newTableBorder p-[12px]">
          {result}
        </div>
      )}
    </div>
  );
};
