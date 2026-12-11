'use client';

import { FC, useCallback, useState } from 'react';
import useSWR from 'swr';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useVariables } from '@gitroom/react/helpers/variable.context';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { Button } from '@gitroom/react/form/button';
import { useUser } from '@gitroom/frontend/components/layout/user.context';
import { useDesignStore } from '@gitroom/frontend/components/design-editor/design.store';

const useImageCredits = () => {
  const fetch = useFetch();
  const { billingEnabled } = useVariables();
  const loadCredits = useCallback(async () => {
    if (!billingEnabled) {
      return {
        credits: 1000,
      };
    }
    return (
      await fetch(`/copilot/credits`, {
        method: 'GET',
      })
    ).json();
  }, [billingEnabled, fetch]);
  return useSWR<{ credits: number }>('copilot-credits', loadCredits);
};

export const DesignAiPanel: FC = () => {
  const t = useT();
  const fetch = useFetch();
  const toaster = useToaster();
  const user = useUser();
  const { billingEnabled } = useVariables();
  const addImage = useDesignStore((state) => state.addImage);
  const { data, mutate } = useImageCredits();
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [image, setImage] = useState<{ output: string; creditId?: string }>();
  const noCredits = !!data && data.credits <= 0;

  const showError = useCallback(() => {
    toaster.show(
      t(
        'design_ai_failed',
        "The image couldn't be generated. Try again in a moment."
      ),
      'warning'
    );
  }, [toaster, t]);

  const generate = useCallback(async () => {
    if (noCredits) {
      if (user?.role === 'USER') {
        toaster.show(
          t(
            'no_ai_credits_ask_admin',
            'You have no AI credits left. Please ask an admin of your organization.'
          ),
          'warning'
        );
        return;
      }
      window.open('/billing', '_blank');
      return;
    }
    if (!prompt.trim()) {
      toaster.show(
        t('please_type_your_prompt', 'Please type your prompt'),
        'warning'
      );
      return;
    }
    setLoading(true);
    setImage(undefined);
    try {
      const response = await fetch(`/media/generate-image`, {
        method: 'POST',
        body: JSON.stringify({
          prompt,
        }),
      });
      // no credits left answers false
      const generated = response.ok ? await response.json() : false;
      if (!generated?.output) {
        showError();
        return;
      }
      setImage({
        output: generated.output,
        creditId: generated.creditId || undefined,
      });
    } catch {
      showError();
    } finally {
      setLoading(false);
      mutate();
    }
  }, [noCredits, prompt, user?.role, fetch, mutate, toaster, showError, t]);

  const insert = useCallback(async () => {
    try {
      await addImage(image.output, image.creditId);
    } catch {
      showError();
    }
  }, [addImage, image, showError]);

  return (
    <div className="flex flex-col gap-[12px]">
      <div className="flex items-baseline justify-between gap-[8px]">
        <div className="text-[14px] font-[600]">
          {t('generate_image_with_ai', 'Generate image with AI')}
        </div>
        {billingEnabled && !!data && (
          <div className="shrink-0 text-[12px] text-textItemBlur">
            {t('design_ai_credits_left', '{{credits}} left', {
              credits: data.credits,
            })}
          </div>
        )}
      </div>
      <textarea
        value={prompt}
        rows={4}
        onChange={(event) => setPrompt(event.target.value)}
        onKeyDown={(event) => {
          // Enter also confirms an input method's word
          if (event.nativeEvent.isComposing || event.keyCode === 229) {
            return;
          }
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            generate();
          }
        }}
        placeholder={t(
          'describe_the_image_you_want_to_generate',
          'Describe the image you want to generate'
        )}
        className="w-full p-[12px] rounded-[8px] bg-newBgColorInner border border-newTableBorder text-[14px] text-textColor outline-none resize-none focus:border-btnPrimary"
      />
      <Button onClick={generate} loading={loading} className="rounded-[8px]">
        {noCredits
          ? t('design_ai_buy_credits', 'Buy more credits')
          : t('generate', 'Generate')}
      </Button>
      {!!image && (
        <>
          <button
            type="button"
            onClick={insert}
            className="rounded-[8px] overflow-hidden border border-newTableBorder transition-colors hover:border-btnPrimary focus-visible:ring-2 focus-visible:ring-btnPrimary"
          >
            <img src={image.output} alt={prompt} className="block w-full" />
          </button>
          <div className="text-[12px] text-textItemBlur">
            {t(
              'design_ai_add_hint',
              'Click the image to add it to your design.'
            )}
          </div>
        </>
      )}
    </div>
  );
};
