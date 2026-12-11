'use client';

import React, { FC, useCallback, useState } from 'react';
import useSWR from 'swr';
import clsx from 'clsx';
import copy from 'copy-to-clipboard';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { Button } from '@gitroom/react/form/button';
import { useModals } from '@gitroom/frontend/components/layout/new-modal';
import { PlatformIcon } from '@gitroom/frontend/components/ui/platform.icon.component';

export interface ChannelGuide {
  identifier: string;
  name: string;
  summary: string;
  portal?: string;
  docs?: string;
  publicUrl: boolean;
  callbackUrl?: string;
  ready: boolean;
  keys: {
    name: string;
    label: string;
    secret: boolean;
    optional: boolean;
    set: boolean;
    locked: boolean;
  }[];
}

export const useChannelGuides = () => {
  const fetch = useFetch();
  const load = useCallback(async () => {
    return (await fetch('/integrations/setup')).json();
  }, []);

  return useSWR<ChannelGuide[]>('channel-guides', load);
};

const inputClass =
  'h-[42px] bg-newBgColorInner px-[16px] outline-none border-newTableBorder border rounded-[8px] text-[14px] disabled:opacity-60';

// What a channel can post and, when the platform needs a developer app, the
// steps to register one and the form to paste its keys into
export const ChannelSetupGuide: FC<{
  guide: ChannelGuide;
  onConnect?: () => void;
}> = (props) => {
  const { onConnect } = props;
  const t = useT();
  const fetch = useFetch();
  const toaster = useToaster();
  const { mutate } = useChannelGuides();
  const [guide, setGuide] = useState(props.guide);
  const [values, setValues] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const local = /^http:\/\/(localhost|127\.)/.test(guide.callbackUrl || '');

  const save = useCallback(async () => {
    setSaving(true);
    const response = await fetch(`/integrations/setup/${guide.identifier}`, {
      method: 'PUT',
      // a box left empty keeps the key already saved
      body: JSON.stringify({
        values: Object.fromEntries(
          Object.entries(values).filter(([, value]) => value.trim())
        ),
      }),
    });
    setSaving(false);
    if (!response.ok) {
      toaster.show(
        t(
          'channel_keys_not_saved',
          'The keys could not be saved. Only an admin can save them'
        ),
        'warning'
      );
      return;
    }

    const updated: ChannelGuide = await response.json();
    setGuide(updated);
    setValues({});
    mutate();
    toaster.show(
      updated.ready
        ? t('channel_ready', 'Saved. You can connect your account now')
        : t('channel_keys_saved', 'Saved'),
      'success'
    );
  }, [guide.identifier, values]);

  return (
    <div className="flex flex-col gap-[20px] text-[14px] max-w-[640px]">
      <div className="flex flex-col gap-[4px]">
        <div className="font-[600]">
          {t('what_you_can_post', 'What you can post')}
        </div>
        <div>{guide.summary}</div>
      </div>

      {!guide.keys.length ? (
        <div>
          {t(
            'nothing_to_register',
            'Nothing to register: press Connect and sign in with your own account details.'
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-[16px]">
          <div className="font-[600]">
            {guide.ready
              ? t('channel_is_set_up', 'Set up. You can change the keys here')
              : t(
                  'channel_needs_setup',
                  'Set it up once, then anyone in your team can connect accounts'
                )}
          </div>
          <ol className="list-decimal ps-[20px] flex flex-col gap-[12px]">
            <li>
              {t('open_the_developer_site', 'Sign in to the developer site of')}{' '}
              {guide.name}
              {guide.portal && (
                <>
                  {' '}
                  (
                  <a
                    href={guide.portal}
                    target="_blank"
                    rel="noreferrer"
                    className="underline"
                  >
                    {guide.portal
                      .replace(/^https?:\/\//, '')
                      .replace(/\/$/, '')}
                  </a>
                  )
                </>
              )}{' '}
              {t(
                'and_create_an_app',
                'with your own account and create an app.'
              )}
            </li>
            {!!guide.callbackUrl && (
              <li className="flex flex-col gap-[8px]">
                <div>
                  {t(
                    'paste_callback_url',
                    'Where it asks for a redirect or callback URL, paste this address:'
                  )}
                </div>
                <div className="flex gap-[8px] items-center">
                  <code className="flex-1 break-all bg-newBgColorInner border border-newTableBorder rounded-[8px] px-[12px] py-[8px]">
                    {guide.callbackUrl}
                  </code>
                  <Button
                    secondary={true}
                    onClick={() => {
                      copy(guide.callbackUrl!);
                      toaster.show(t('copied', 'Copied'), 'success');
                    }}
                  >
                    {t('copy', 'Copy')}
                  </Button>
                </div>
              </li>
            )}
            <li>
              {t(
                'paste_the_keys',
                'Copy the keys the site shows you into these boxes and press Save.'
              )}
            </li>
          </ol>

          {local && !guide.publicUrl && (
            <div className="rounded-[8px] border border-newTableBorder p-[12px]">
              {t(
                'local_address_note',
                'This app runs at a local address. If the site refuses it and asks for an https address, give the app a public address first.'
              )}
            </div>
          )}

          <div className="flex flex-col gap-[12px]">
            {guide.keys.map((key) => (
              <label key={key.name} className="flex flex-col gap-[6px]">
                <span>
                  {key.label}
                  {key.optional && ` (${t('optional', 'optional')})`}
                </span>
                <input
                  className={inputClass}
                  type={key.secret ? 'password' : 'text'}
                  autoComplete="off"
                  disabled={key.locked}
                  value={values[key.name] || ''}
                  placeholder={
                    key.locked
                      ? t(
                          'set_in_server_configuration',
                          'Set in the server configuration'
                        )
                      : key.set
                      ? t('saved_type_to_replace', 'Saved, type to replace it')
                      : key.name
                  }
                  onChange={(e) =>
                    setValues((current) => ({
                      ...current,
                      [key.name]: e.target.value,
                    }))
                  }
                />
              </label>
            ))}
          </div>
          <div>
            <Button
              loading={saving}
              disabled={!Object.values(values).some((p) => p.trim())}
              onClick={save}
            >
              {t('save_keys', 'Save keys')}
            </Button>
          </div>
        </div>
      )}

      {guide.publicUrl && (
        <div className="rounded-[8px] border border-yellow-500/50 bg-yellow-500/10 p-[12px]">
          {guide.name}{' '}
          {t(
            'needs_public_address',
            'downloads the pictures and videos of your posts from this app, so posts with media only work once the app has a public https address that the internet can reach.'
          )}
        </div>
      )}

      <div className="flex gap-[12px] items-center flex-wrap">
        {!!onConnect && guide.ready && (
          <Button onClick={onConnect}>
            {t('connect', 'Connect')} {guide.name}
          </Button>
        )}
        <a
          href={`https://docs.postiz.com/self-host/providers/${
            guide.docs || 'overview'
          }`}
          target="_blank"
          rel="noreferrer"
          className="underline"
        >
          {t('detailed_steps', 'Detailed steps with pictures')}
        </a>
      </div>
    </div>
  );
};

// Every network in one place: what it can post and whether it is set up
export const ChannelSetupList: FC = () => {
  const t = useT();
  const modal = useModals();
  const { data, isLoading } = useChannelGuides();

  const open = useCallback(
    (guide: ChannelGuide) => () => {
      modal.openModal({
        title: `${t('set_up', 'Set up')} ${guide.name}`,
        withCloseButton: true,
        children: <ChannelSetupGuide guide={guide} />,
      });
    },
    []
  );

  if (isLoading || !Array.isArray(data)) {
    return <div className="animate-pulse">{t('loading', 'Loading...')}</div>;
  }

  return (
    <div className="flex flex-col gap-[16px]">
      <h3 className="text-[20px]">{t('social_networks', 'Social networks')}</h3>
      <div className="text-[14px]">
        {t(
          'social_networks_intro',
          'Every network you can post to. Ready ones can be connected from the calendar now; the others need a free developer app first. Click one to see what it can post and how to set it up.'
        )}
      </div>
      <div className="flex flex-col gap-[8px]">
        {data.map((guide) => (
          <div
            key={guide.identifier}
            onClick={open(guide)}
            className="flex gap-[12px] items-center p-[12px] rounded-[8px] bg-newTableHeader cursor-pointer hover:bg-boxHover"
          >
            <PlatformIcon
              identifier={guide.identifier}
              size={32}
              iconClassName="w-[32px] h-[32px] rounded-full"
            />
            <div className="flex-1 flex flex-col gap-[2px] min-w-0">
              <div className="text-[14px] font-[600]">{guide.name}</div>
              <div className="text-[12px] opacity-80">{guide.summary}</div>
            </div>
            <div
              className={clsx(
                'text-[12px] px-[8px] py-[2px] rounded-full whitespace-nowrap',
                guide.ready
                  ? 'bg-green-500/20 text-green-500'
                  : 'bg-yellow-500/20 text-yellow-500'
              )}
            >
              {guide.ready
                ? t('ready', 'Ready')
                : t('needs_setup', 'Needs setup')}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
