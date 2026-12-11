import { videoWrapper } from '@gitroom/frontend/components/videos/video.wrapper';
import { FC, useCallback } from 'react';
import { useFormContext } from 'react-hook-form';
import useSWR from 'swr';
import { useVideo } from '@gitroom/frontend/components/videos/video.context.wrapper';
import { useVideoFunction } from '@gitroom/frontend/components/videos/video.render.component';
import { Textarea } from '@gitroom/react/form/textarea';
import { Select } from '@gitroom/react/form/select';
import { MultiMediaComponent } from '@gitroom/frontend/components/media/media.component';
import { hasExtension } from '@gitroom/helpers/utils/has.extension';

const useLocalStudioModels = () => {
  const videoFunction = useVideoFunction();
  const load = useCallback(() => videoFunction('models', {}), [videoFunction]);
  return useSWR<{ id: string; name: string }[]>('local-studio-models', load);
};

const LocalStudioSettings: FC = () => {
  const { register, watch, setValue, formState } = useFormContext();
  const { value } = useVideo();
  const { data, isLoading } = useLocalStudioModels();
  // an error from the studio comes back as an object, not a list
  const models = Array.isArray(data) ? data : undefined;
  const images = watch('images') || [];

  return (
    <div className="flex flex-col gap-[12px]">
      <div className="text-[14px] text-textColor/80">
        Made on your own computer with your local studio. It is free, but a
        video takes from 20 minutes to several hours, so it is made in the
        background and appears in your media library when it is ready.
      </div>
      <Textarea
        label="Prompt"
        name="prompt"
        {...register('prompt', {
          required: true,
          minLength: 5,
          value,
        })}
        error={formState?.errors?.prompt?.message}
      />
      <div className="text-[14px]">
        Images (optional): one image is animated, two to four are used as
        references
      </div>
      <MultiMediaComponent
        allData={[]}
        dummy={true}
        text="Images"
        description="Images"
        name="images"
        label="Media"
        value={images}
        onChange={(val) =>
          setValue(
            'images',
            val.target.value
              .filter((f) => !hasExtension(f.path, 'mp4'))
              .slice(0, 4)
          )
        }
      />
      <Select
        label="Quality"
        name="quality"
        extraForm={{ value: 'standard' }}
      >
        <option value="draft">Draft: fastest, for trying an idea</option>
        <option value="standard">Standard</option>
        <option value="high">High: slowest, best looking</option>
      </Select>
      <Select label="Model" name="model" extraForm={{ value: 'auto' }}>
        <option value="auto">Let the studio choose</option>
        {(models || []).map((model) => (
          <option key={model.id} value={model.id}>
            {model.name}
          </option>
        ))}
      </Select>
      {!isLoading && !models && (
        <div className="text-[14px] text-red-400">
          The local studio is not reachable. Start it on your computer, then
          open this window again.
        </div>
      )}
    </div>
  );
};

videoWrapper('local-studio', LocalStudioSettings);
