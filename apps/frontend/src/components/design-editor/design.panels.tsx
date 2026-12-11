'use client';

import {
  ButtonHTMLAttributes,
  FC,
  ReactNode,
  useCallback,
  useRef,
  useState,
} from 'react';
import clsx from 'clsx';
import { useShallow } from 'zustand/react/shallow';
import { makeId } from '@gitroom/nestjs-libraries/services/make.is';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { useMediaDirectory } from '@gitroom/react/helpers/use.media.directory';
import { useModals } from '@gitroom/frontend/components/layout/new-modal';
import { useUser } from '@gitroom/frontend/components/layout/user.context';
import {
  MediaBox,
  mediaLibrarySize,
} from '@gitroom/frontend/components/media/media.component';
import { useDesignStore } from '@gitroom/frontend/components/design-editor/design.store';
import {
  ColorSwatch,
  DesignIcon,
} from '@gitroom/frontend/components/design-editor/design.toolbar';
import { DesignAiPanel } from '@gitroom/frontend/components/design-editor/design.ai.panel';

const SIZES = [
  {
    key: 'design_size_instagram_square',
    label: 'Instagram square',
    width: 1080,
    height: 1080,
  },
  {
    key: 'design_size_instagram_portrait',
    label: 'Instagram portrait',
    width: 1080,
    height: 1350,
  },
  {
    key: 'design_size_story',
    label: 'Story / Reel',
    width: 1080,
    height: 1920,
  },
  {
    key: 'design_size_landscape',
    label: 'X / LinkedIn landscape',
    width: 1200,
    height: 675,
  },
  {
    key: 'design_size_linkedin',
    label: 'LinkedIn link preview',
    width: 1200,
    height: 627,
  },
  {
    key: 'design_size_youtube',
    label: 'YouTube thumbnail',
    width: 1280,
    height: 720,
  },
];
const MIN_SIZE = 50;
const MAX_SIZE = 4096;

const BACKGROUNDS = [
  '#ffffff',
  '#e5e7eb',
  '#6b7280',
  '#000000',
  '#612bd3',
  '#fc69ff',
  '#ef4444',
  '#f97316',
  '#facc15',
  '#22c55e',
  '#14b8a6',
  '#3b82f6',
];

const PanelButton: FC<ButtonHTMLAttributes<HTMLButtonElement>> = ({
  className,
  ...props
}) => (
  <button
    type="button"
    {...props}
    className={clsx(
      'h-[40px] px-[12px] rounded-[8px] bg-btnSimple text-[14px] font-[500] flex items-center justify-center gap-[8px] transition-opacity hover:opacity-80 disabled:opacity-40 disabled:pointer-events-none focus-visible:ring-2 focus-visible:ring-btnPrimary',
      className
    )}
  />
);

const Section: FC<{ title: string; children: ReactNode }> = ({
  title,
  children,
}) => (
  <div className="flex flex-col gap-[10px]">
    <div className="text-[14px] font-[600]">{title}</div>
    {children}
  </div>
);

const readAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

// the images come from the media library or the computer, never from a link
const ImageSources: FC<{
  multiple?: boolean;
  onPick: (sources: string[]) => void;
}> = ({ multiple, onPick }) => {
  const t = useT();
  const modals = useModals();
  const mediaDirectory = useMediaDirectory();
  const fileRef = useRef<HTMLInputElement>(null);

  const openLibrary = useCallback(() => {
    modals.openModal({
      title: t('media_library', 'Media Library'),
      askClose: false,
      closeOnEscape: true,
      fullScreen: true,
      size: mediaLibrarySize(),
      height: mediaLibrarySize(),
      children: (close) => (
        <MediaBox
          type="image"
          closeModal={close}
          setMedia={(media) =>
            onPick(media.map((p) => mediaDirectory.set(p.path)))
          }
        />
      ),
    });
  }, [modals, mediaDirectory, onPick, t]);

  return (
    <>
      <PanelButton onClick={openLibrary}>
        {t('design_from_media_library', 'Choose from media library')}
      </PanelButton>
      <PanelButton onClick={() => fileRef.current?.click()}>
        {t('design_from_computer', 'Choose from your computer')}
      </PanelButton>
      <input
        ref={fileRef}
        type="file"
        className="hidden"
        accept="image/png,image/jpeg,image/webp,image/gif"
        multiple={multiple}
        onChange={async (event) => {
          const files = Array.from(event.target.files || []);
          event.target.value = '';
          onPick(await Promise.all(files.map(readAsDataUrl)));
        }}
      />
    </>
  );
};

const TextPanel: FC = () => {
  const t = useT();
  const { width, height, addElement } = useDesignStore(
    useShallow((state) => ({
      width: state.design.width,
      height: state.design.height,
      addElement: state.addElement,
    }))
  );

  const addText = (text: string, size: number, bold: boolean) => {
    const fontSize = Math.max(8, Math.round(width * size));
    const boxWidth = width * 0.8;
    addElement({
      id: makeId(10),
      type: 'text',
      text,
      x: (width - boxWidth) / 2,
      y: (height - fontSize * 1.2) / 2,
      rotation: 0,
      width: boxWidth,
      fontSize,
      fontFamily: 'Arial',
      fill: '#000000',
      bold,
      italic: false,
      underline: false,
      align: 'center',
    });
  };

  return (
    <div className="flex flex-col gap-[8px]">
      <PanelButton
        className="!h-[56px] !justify-start !text-[22px] !font-[700]"
        onClick={() => addText(t('design_heading_text', 'Heading'), 0.09, true)}
      >
        {t('design_add_heading', 'Add a heading')}
      </PanelButton>
      <PanelButton
        className="!h-[48px] !justify-start !text-[17px] !font-[600]"
        onClick={() =>
          addText(t('design_subheading_text', 'Subheading'), 0.06, true)
        }
      >
        {t('design_add_subheading', 'Add a subheading')}
      </PanelButton>
      <PanelButton
        className="!justify-start !text-[13px] !font-[400]"
        onClick={() => addText(t('design_body_text', 'Body text'), 0.04, false)}
      >
        {t('design_add_body', 'Add body text')}
      </PanelButton>
      <div className="text-[12px] text-textItemBlur mt-[8px]">
        {t(
          'design_text_hint',
          'Double-click text on the canvas to edit it. Press Enter to finish, or Shift+Enter for a new line.'
        )}
      </div>
    </div>
  );
};

const ImagesPanel: FC = () => {
  const t = useT();
  const toaster = useToaster();
  const addImage = useDesignStore((state) => state.addImage);

  const addImages = useCallback(
    async (sources: string[]) => {
      for (const src of sources) {
        try {
          await addImage(src);
        } catch {
          toaster.show(
            t(
              'design_image_failed',
              "This image can't be used in a design. Try another one, or choose it from your computer."
            ),
            'warning'
          );
        }
      }
    },
    [addImage, toaster, t]
  );

  return (
    <div className="flex flex-col gap-[8px]">
      <ImageSources multiple={true} onPick={addImages} />
    </div>
  );
};

const ShapesPanel: FC = () => {
  const t = useT();
  const { width, height, addElement } = useDesignStore(
    useShallow((state) => ({
      width: state.design.width,
      height: state.design.height,
      addElement: state.addElement,
    }))
  );
  const side = Math.round(Math.min(width, height) * 0.4);

  const shapes = [
    {
      label: t('design_rectangle', 'Rectangle'),
      preview: <div className="w-[40px] h-[30px] rounded-[2px] bg-current" />,
      add: () =>
        addElement({
          id: makeId(10),
          type: 'rect',
          x: (width - side) / 2,
          y: (height - side) / 2,
          rotation: 0,
          width: side,
          height: side,
          fill: '#d1d5db',
        }),
    },
    {
      label: t('design_ellipse', 'Ellipse'),
      preview: <div className="w-[34px] h-[34px] rounded-full bg-current" />,
      add: () =>
        addElement({
          id: makeId(10),
          type: 'ellipse',
          x: width / 2,
          y: height / 2,
          rotation: 0,
          width: side,
          height: side,
          fill: '#d1d5db',
        }),
    },
    {
      label: t('design_line', 'Line'),
      preview: <div className="w-[40px] h-[3px] rounded-full bg-current" />,
      add: () =>
        addElement({
          id: makeId(10),
          type: 'line',
          x: width * 0.25,
          y: height / 2,
          rotation: 0,
          width: width * 0.5,
          stroke: '#000000',
          strokeWidth: Math.max(2, Math.round(width * 0.008)),
        }),
    },
  ];

  return (
    <div className="grid grid-cols-3 gap-[8px]">
      {shapes.map((shape) => (
        <button
          key={shape.label}
          type="button"
          onClick={shape.add}
          className="flex flex-col items-center justify-center gap-[10px] aspect-square rounded-[8px] bg-btnSimple text-[12px] transition-opacity hover:opacity-80 focus-visible:ring-2 focus-visible:ring-btnPrimary"
        >
          <div className="h-[34px] flex items-center">{shape.preview}</div>
          {shape.label}
        </button>
      ))}
    </div>
  );
};

const BackgroundPanel: FC = () => {
  const t = useT();
  const toaster = useToaster();
  const { background, backgroundImage, change, setBackgroundImage } =
    useDesignStore(
      useShallow((state) => ({
        background: state.design.background,
        backgroundImage: state.design.backgroundImage,
        change: state.change,
        setBackgroundImage: state.setBackgroundImage,
      }))
    );

  const setColor = (color: string, key?: string) =>
    change((design) => ({ ...design, background: color }), key);

  const pickImage = useCallback(
    async ([src]: string[]) => {
      if (!src) {
        return;
      }
      try {
        await setBackgroundImage(src);
      } catch {
        toaster.show(
          t(
            'design_image_failed',
            "This image can't be used in a design. Try another one, or choose it from your computer."
          ),
          'warning'
        );
      }
    },
    [setBackgroundImage, toaster, t]
  );

  return (
    <div className="flex flex-col gap-[24px]">
      <Section title={t('design_background_color', 'Background color')}>
        <div className="grid grid-cols-6 gap-[8px]">
          {BACKGROUNDS.map((color) => (
            <button
              key={color}
              type="button"
              title={color}
              aria-label={color}
              aria-pressed={background === color}
              onClick={() => setColor(color)}
              className={clsx(
                'aspect-square rounded-[6px] border border-newTableBorder focus-visible:ring-2 focus-visible:ring-btnPrimary',
                background === color &&
                  'ring-2 ring-btnPrimary ring-offset-2 ring-offset-newBgColorInner'
              )}
              style={{ backgroundColor: color }}
            />
          ))}
        </div>
        <div className="flex items-center gap-[10px] text-[13px]">
          <ColorSwatch
            label={t('design_custom_color', 'Custom color')}
            value={background}
            onChange={(color) => setColor(color, 'background')}
          />
          {t('design_custom_color', 'Custom color')}
        </div>
      </Section>
      <Section title={t('design_background_image', 'Background image')}>
        {backgroundImage ? (
          <>
            <img
              src={backgroundImage.src}
              alt=""
              className="w-full aspect-video object-cover rounded-[8px] border border-newTableBorder"
            />
            <PanelButton onClick={() => setBackgroundImage(undefined)}>
              {t('design_remove_background_image', 'Remove background image')}
            </PanelButton>
          </>
        ) : (
          <ImageSources onPick={pickImage} />
        )}
      </Section>
    </div>
  );
};

// lets an element be picked even when another one covers it on the canvas
const LayersPanel: FC = () => {
  const t = useT();
  const { elements, selectedId, select } = useDesignStore(
    useShallow((state) => ({
      elements: state.design.elements,
      selectedId: state.selectedId,
      select: state.select,
    }))
  );

  if (!elements.length) {
    return (
      <div className="text-[13px] text-textItemBlur">
        {t(
          'design_layers_empty',
          'Text, images and shapes you add are listed here, top layer first.'
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-[4px]">
      {[...elements].reverse().map((element) => (
        <button
          key={element.id}
          type="button"
          aria-pressed={element.id === selectedId}
          onClick={() => select(element.id)}
          className={clsx(
            'flex items-center gap-[10px] h-[40px] px-[10px] rounded-[8px] text-[13px] text-start transition-colors focus-visible:ring-2 focus-visible:ring-btnPrimary',
            element.id === selectedId
              ? 'text-textItemFocused bg-boxFocused'
              : 'hover:bg-boxHover'
          )}
        >
          <DesignIcon
            name={
              element.type === 'text'
                ? 'text'
                : element.type === 'image'
                ? 'image'
                : element.type === 'line'
                ? 'minus'
                : 'shapes'
            }
          />
          <span className="truncate">
            {element.type === 'text'
              ? element.text
              : element.type === 'image'
              ? t('design_image', 'Image')
              : element.type === 'rect'
              ? t('design_rectangle', 'Rectangle')
              : element.type === 'ellipse'
              ? t('design_ellipse', 'Ellipse')
              : t('design_line', 'Line')}
          </span>
        </button>
      ))}
    </div>
  );
};

const SizePanel: FC = () => {
  const t = useT();
  const { width, height, change } = useDesignStore(
    useShallow((state) => ({
      width: state.design.width,
      height: state.design.height,
      change: state.change,
    }))
  );
  // typed values belong to one design size, a new size shows its own numbers
  const size = `${width}x${height}`;
  const [typed, setTyped] = useState<{
    size: string;
    width: string;
    height: string;
  }>();
  const custom =
    typed?.size === size
      ? typed
      : { size, width: String(width), height: String(height) };

  const resize = (newWidth: number, newHeight: number) =>
    change((design) =>
      design.width === newWidth && design.height === newHeight
        ? design
        : { ...design, width: newWidth, height: newHeight }
    );

  const customWidth = Math.round(Number(custom.width));
  const customHeight = Math.round(Number(custom.height));
  const valid = [customWidth, customHeight].every(
    (value) => value >= MIN_SIZE && value <= MAX_SIZE
  );

  return (
    <div className="flex flex-col gap-[24px]">
      <div className="flex flex-col gap-[4px]">
        {SIZES.map((preset) => {
          const active = preset.width === width && preset.height === height;
          return (
            <button
              key={preset.key}
              type="button"
              aria-pressed={active}
              onClick={() => resize(preset.width, preset.height)}
              className={clsx(
                'flex items-center gap-[12px] p-[8px] rounded-[8px] text-start transition-colors focus-visible:ring-2 focus-visible:ring-btnPrimary',
                active
                  ? 'text-textItemFocused bg-boxFocused'
                  : 'hover:bg-boxHover'
              )}
            >
              <div className="shrink-0 w-[32px] h-[32px] flex items-center justify-center">
                <div
                  className="border-[1.5px] border-current rounded-[3px]"
                  style={{
                    width: 26 * Math.min(1, preset.width / preset.height),
                    height: 26 * Math.min(1, preset.height / preset.width),
                  }}
                />
              </div>
              <div className="flex flex-col">
                <div className="text-[14px] font-[500]">
                  {t(preset.key, preset.label)}
                </div>
                <div className="text-[12px] text-textItemBlur tabular-nums">
                  {preset.width} × {preset.height}
                </div>
              </div>
            </button>
          );
        })}
      </div>
      <Section title={t('design_custom_size', 'Custom size')}>
        <div className="flex gap-[8px]">
          {(['width', 'height'] as const).map((side) => (
            <label
              key={side}
              className="flex-1 flex flex-col gap-[4px] text-[12px] text-textItemBlur"
            >
              {side === 'width'
                ? t('design_width', 'Width')
                : t('design_height', 'Height')}
              <input
                type="number"
                min={MIN_SIZE}
                max={MAX_SIZE}
                value={custom[side]}
                onChange={(event) =>
                  setTyped({ ...custom, [side]: event.target.value })
                }
                className="h-[40px] w-full px-[10px] rounded-[8px] bg-newBgColorInner border border-newTableBorder text-[14px] text-textColor outline-none focus:border-btnPrimary"
              />
            </label>
          ))}
        </div>
        {!valid && (
          <div className="text-[12px] text-red-400">
            {t(
              'design_size_limits',
              'Use a size between {{min}} and {{max}} pixels.',
              { min: MIN_SIZE, max: MAX_SIZE }
            )}
          </div>
        )}
        <PanelButton
          disabled={
            !valid || (customWidth === width && customHeight === height)
          }
          onClick={() => resize(customWidth, customHeight)}
        >
          {t('design_resize', 'Resize')}
        </PanelButton>
      </Section>
    </div>
  );
};

export const DesignPanels: FC = () => {
  const t = useT();
  const user = useUser();
  const [tab, setTab] = useState('text');
  // a panel opened once stays mounted, so a generated image survives a tab
  // switch, and the AI credits load only once that panel is opened
  const [opened, setOpened] = useState(['text']);

  const tabs = [
    {
      id: 'text',
      icon: 'text' as const,
      label: t('design_tab_text', 'Text'),
      panel: <TextPanel />,
    },
    {
      id: 'images',
      icon: 'image' as const,
      label: t('design_tab_images', 'Images'),
      panel: <ImagesPanel />,
    },
    {
      id: 'shapes',
      icon: 'shapes' as const,
      label: t('design_tab_shapes', 'Shapes'),
      panel: <ShapesPanel />,
    },
    {
      id: 'background',
      icon: 'background' as const,
      label: t('design_tab_background', 'Background'),
      panel: <BackgroundPanel />,
    },
    {
      id: 'layers',
      icon: 'layers' as const,
      label: t('design_tab_layers', 'Layers'),
      panel: <LayersPanel />,
    },
    {
      id: 'size',
      icon: 'size' as const,
      label: t('design_tab_size', 'Size'),
      panel: <SizePanel />,
    },
    ...(user?.tier?.image_generator
      ? [
          {
            id: 'ai',
            icon: 'ai' as const,
            label: t('design_tab_ai', 'AI image'),
            panel: <DesignAiPanel />,
          },
        ]
      : []),
  ];
  const current = tabs.find((p) => p.id === tab) || tabs[0];

  return (
    <div className="shrink-0 flex border-e border-newTableBorder">
      <div
        role="tablist"
        aria-orientation="vertical"
        className="w-[88px] p-[8px] flex flex-col gap-[4px] border-e border-newTableBorder"
      >
        {tabs.map((p) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            aria-selected={p.id === current.id}
            onClick={() => {
              setTab(p.id);
              setOpened((list) =>
                list.includes(p.id) ? list : [...list, p.id]
              );
            }}
            className={clsx(
              'flex flex-col items-center gap-[4px] py-[10px] rounded-[8px] text-[11px] font-[500] transition-colors focus-visible:ring-2 focus-visible:ring-btnPrimary',
              p.id === current.id
                ? 'text-textItemFocused bg-boxFocused'
                : 'text-textItemBlur hover:text-textColor hover:bg-boxHover'
            )}
          >
            <DesignIcon name={p.icon} size={20} />
            {p.label}
          </button>
        ))}
      </div>
      <div className="w-[264px] maxMedia:w-[232px] p-[16px] overflow-y-auto scrollbar scrollbar-thumb-newColColor scrollbar-track-newBgColorInner">
        {tabs
          .filter((p) => opened.includes(p.id))
          .map((p) => (
            <div
              key={p.id}
              role="tabpanel"
              aria-label={p.label}
              hidden={p.id !== current.id}
            >
              {p.panel}
            </div>
          ))}
      </div>
    </div>
  );
};
