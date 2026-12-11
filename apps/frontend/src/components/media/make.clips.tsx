'use client';

import React, { FC, MouseEvent, useCallback, useMemo, useState } from 'react';
import useSWR from 'swr';
import clsx from 'clsx';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { Select } from '@gitroom/react/form/select';
import { useModals } from '@gitroom/frontend/components/layout/new-modal';
import { useIntegrationList } from '@gitroom/frontend/components/launches/helpers/use.integration.list';
import { PickPlatforms } from '@gitroom/frontend/components/launches/helpers/pick.platform.component';
import { Integrations } from '@gitroom/frontend/components/launches/calendar.context';
import { ScissorsIcon } from '@gitroom/frontend/components/ui/icons';

// Clipping needs a media service, a transcriber and an AI model, so only
// some installations offer it
export const useClippingAvailable = () => {
  const fetch = useFetch();
  const load = useCallback(async () => {
    return (await (await fetch('/clipping/available')).json())
      .available as boolean;
  }, []);

  return useSWR('clipping-available', load, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    revalidateIfStale: false,
  });
};

const MakeClipsModal: FC<{ path: string }> = ({ path }) => {
  const fetch = useFetch();
  const t = useT();
  const toaster = useToaster();
  const modals = useModals();
  const { data: integrations } = useIntegrationList();
  const [clips, setClips] = useState(5);
  const [fit, setFit] = useState<'blur' | 'crop'>('blur');
  const [channels, setChannels] = useState<Integrations[]>([]);
  const [starting, setStarting] = useState(false);

  const enabledIntegrations = useMemo(
    () => (integrations || []).filter((p: Integrations) => !p.disabled),
    [integrations]
  );

  const start = useCallback(async () => {
    setStarting(true);
    try {
      const response = await fetch('/clipping', {
        method: 'POST',
        body: JSON.stringify({
          url: path,
          clips,
          fit,
          integrations: channels.map((p) => p.id),
        }),
      });

      if (!response.ok) {
        const { message } = await response.json().catch(() => ({}));
        toaster.show(
          (Array.isArray(message) ? message.join(', ') : message) ||
            t('clipping_could_not_start', 'The clips could not be started'),
          'warning'
        );
        return;
      }

      toaster.show(
        t(
          'clipping_started',
          'Making your clips. They will appear in the media library when they are ready.'
        ),
        'success'
      );
      modals.closeCurrent();
    } finally {
      setStarting(false);
    }
  }, [path, clips, fit, channels]);

  return (
    <div className="flex flex-col gap-[20px]">
      <div className="text-[14px] text-newTextColor/[0.6]">
        {t(
          'make_clips_description',
          'The best moments of this video become short vertical videos with captions. It takes a few minutes, and the clips appear in your media library when they are ready.'
        )}
      </div>
      <Select
        label="Number of clips"
        translationKey="label_number_of_clips"
        name="clips"
        disableForm={true}
        hideErrors={true}
        value={clips}
        onChange={(e) => setClips(+e.target.value)}
      >
        {[...new Array(10)].map((_, index) => (
          <option key={index} value={index + 1}>
            {index + 1}
          </option>
        ))}
      </Select>
      <div className="flex flex-col gap-[6px]">
        <div className="text-[14px]">
          {t('clips_fit', 'How the video fills the vertical clip')}
        </div>
        <div className="flex gap-[8px] mobile:flex-col">
          {(
            [
              {
                value: 'blur',
                title: t('clips_fit_blur', 'Whole picture'),
                description: t(
                  'clips_fit_blur_description',
                  'Keeps all of the picture, over a blurred copy of it'
                ),
              },
              {
                value: 'crop',
                title: t('clips_fit_crop', 'Fill the screen'),
                description: t(
                  'clips_fit_crop_description',
                  'Keeps the middle of the picture and cuts the sides'
                ),
              },
            ] as const
          ).map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setFit(option.value)}
              className={clsx(
                'flex-1 flex flex-col gap-[4px] p-[12px] rounded-[8px] border text-start',
                fit === option.value
                  ? 'border-btnPrimary'
                  : 'border-newTableBorder'
              )}
            >
              <div className="text-[14px] font-[600]">{option.title}</div>
              <div className="text-[12px] text-newTextColor/[0.6]">
                {option.description}
              </div>
            </button>
          ))}
        </div>
      </div>
      {!!enabledIntegrations.length && (
        <div className="flex flex-col gap-[6px]">
          <div className="text-[14px]">
            {t('clips_drafts', 'Draft posts (optional)')}
          </div>
          <div className="text-[12px] text-newTextColor/[0.6]">
            {t(
              'clips_drafts_description',
              'Every clip becomes a draft post on the channels you pick. Nothing is scheduled or published.'
            )}
          </div>
          <PickPlatforms
            integrations={enabledIntegrations}
            selectedIntegrations={channels}
            onChange={(selected, done) => {
              setChannels(selected);
              done();
            }}
            singleSelect={false}
            isMain={true}
            toolTip={true}
          />
        </div>
      )}
      <div className="flex justify-end gap-[8px]">
        <button
          type="button"
          onClick={() => modals.closeCurrent()}
          className="cursor-pointer h-[44px] px-[20px] items-center justify-center border border-newTextColor/10 flex rounded-[8px]"
        >
          {t('cancel', 'Cancel')}
        </button>
        <button
          type="button"
          onClick={start}
          disabled={starting}
          className="cursor-pointer text-white disabled:opacity-80 disabled:cursor-not-allowed h-[44px] px-[20px] items-center justify-center bg-btnPrimary flex rounded-[8px] gap-[8px]"
        >
          {starting && (
            <div className="animate-spin h-[16px] w-[16px] border-2 border-white border-t-transparent rounded-full" />
          )}
          {t('make_clips', 'Make clips')}
        </button>
      </div>
    </div>
  );
};

// On a video of the media library: its best moments become captioned
// vertical clips, which land in the media library
export const MakeClipsButton: FC<{ path: string; className?: string }> = ({
  path,
  className,
}) => {
  const t = useT();
  const modals = useModals();

  const open = useCallback(
    (e: MouseEvent) => {
      e.stopPropagation();
      modals.openModal({
        title: t('make_clips', 'Make clips'),
        withCloseButton: true,
        children: <MakeClipsModal path={path} />,
      });
    },
    [path]
  );

  return (
    <button
      type="button"
      onClick={open}
      className={clsx(
        'items-center gap-[4px] h-[24px] px-[8px] rounded-[4px] bg-black/60 hover:bg-btnPrimary text-white text-[12px] font-[500]',
        className
      )}
    >
      <ScissorsIcon size={14} />
      {t('make_clips', 'Make clips')}
    </button>
  );
};
