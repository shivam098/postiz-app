'use client';

import { FC, ReactNode, useState } from 'react';
import clsx from 'clsx';
import { useShallow } from 'zustand/react/shallow';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { TrashIcon } from '@gitroom/frontend/components/ui/icons';
import {
  DesignElement,
  DesignTextElement,
  useDesignStore,
} from '@gitroom/frontend/components/design-editor/design.store';

// one button steps through them, as the toolbar has no room for three
const ALIGNMENTS = ['left', 'center', 'right'] as const;

const FONTS = [
  'Arial',
  'Verdana',
  'Tahoma',
  'Trebuchet MS',
  'Georgia',
  'Times New Roman',
  'Courier New',
  'Impact',
];

const icons = {
  undo: <path d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />,
  redo: <path d="m15 14 5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />,
  bold: <path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z" />,
  italic: <path d="M19 4h-9M14 20H5M15 4 9 20" />,
  underline: <path d="M6 4v6a6 6 0 0 0 12 0V4M4 20h16" />,
  alignLeft: <path d="M21 6H3M15 12H3M17 18H3" />,
  alignCenter: <path d="M21 6H3M17 12H7M19 18H5" />,
  alignRight: <path d="M21 6H3M21 12H9M21 18H7" />,
  forward: <path d="M12 19V5M5 12l7-7 7 7" />,
  backward: <path d="M12 5v14M19 12l-7 7-7-7" />,
  duplicate: (
    <>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M4 16V6a2 2 0 0 1 2-2h10" />
    </>
  ),
  minus: <path d="M5 12h14" />,
  text: <path d="M4 7V4h16v3M9 20h6M12 4v16" />,
  image: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <circle cx="9" cy="9" r="2" />
      <path d="m21 15-5-5L5 21" />
    </>
  ),
  shapes: (
    <>
      <rect x="3" y="3" width="9" height="9" rx="1" />
      <circle cx="16.5" cy="16.5" r="4.5" />
    </>
  ),
  background: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="M3 15 15 3M9 21 21 9" />
    </>
  ),
  layers: <path d="m12 3 9 5-9 5-9-5zM3 13l9 5 9-5" />,
  size: <path d="M8 3H3v5M16 3h5v5M21 16v5h-5M3 16v5h5" />,
  ai: (
    <path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 3v4M17 5h4" />
  ),
};

export const DesignIcon: FC<{ name: keyof typeof icons; size?: number }> = ({
  name,
  size = 18,
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {icons[name]}
  </svg>
);

export const ToolButton: FC<{
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}> = ({ label, active, disabled, onClick, children }) => (
  <button
    type="button"
    title={label}
    aria-label={label}
    aria-pressed={active}
    disabled={disabled}
    onClick={onClick}
    className={clsx(
      'shrink-0 w-[32px] h-[32px] rounded-[6px] flex items-center justify-center transition-colors focus-visible:ring-2 focus-visible:ring-btnPrimary disabled:opacity-40 disabled:pointer-events-none',
      active ? 'text-textItemFocused bg-boxFocused' : 'hover:bg-boxHover'
    )}
  >
    {children}
  </button>
);

export const ColorSwatch: FC<{
  label: string;
  value: string;
  onChange: (value: string) => void;
}> = ({ label, value, onChange }) => (
  <label
    title={label}
    className="relative shrink-0 w-[32px] h-[32px] rounded-[6px] border border-newTableBorder cursor-pointer focus-within:ring-2 focus-within:ring-btnPrimary"
    style={{ backgroundColor: value }}
  >
    <input
      type="color"
      aria-label={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
    />
  </label>
);

export const NumberField: FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}> = ({ label, value, min, max, onChange }) => {
  // what is being typed, until the field is left it is not rewritten by the
  // value it changes
  const [draft, setDraft] = useState<string>();

  return (
    <input
      type="number"
      title={label}
      aria-label={label}
      min={min}
      max={max}
      value={draft ?? String(Math.round(value))}
      onChange={(event) => {
        setDraft(event.target.value);
        const next = Math.round(Number(event.target.value));
        if (event.target.value !== '' && next >= min && next <= max) {
          onChange(next);
        }
      }}
      onBlur={() => setDraft(undefined)}
      className="shrink-0 h-[32px] w-[56px] px-[8px] rounded-[6px] bg-newBgColorInner border border-newTableBorder text-[13px] outline-none focus:border-btnPrimary"
    />
  );
};

const Divider: FC = () => (
  <div className="shrink-0 w-px h-[24px] bg-newTableBorder" />
);

const TextControls: FC<{
  element: DesignTextElement;
  update: (attrs: Partial<DesignElement>, key?: string) => void;
}> = ({ element, update }) => {
  const t = useT();
  return (
    <>
      <select
        aria-label={t('design_font', 'Font')}
        title={t('design_font', 'Font')}
        value={element.fontFamily}
        onChange={(event) => update({ fontFamily: event.target.value })}
        className="shrink-0 h-[32px] w-[112px] px-[8px] rounded-[6px] bg-newBgColorInner border border-newTableBorder text-[13px] outline-none focus:border-btnPrimary"
        style={{ fontFamily: element.fontFamily }}
      >
        {FONTS.map((font) => (
          <option key={font} value={font} style={{ fontFamily: font }}>
            {font}
          </option>
        ))}
      </select>
      <NumberField
        label={t('design_font_size', 'Font size')}
        value={element.fontSize}
        min={4}
        max={800}
        onChange={(fontSize) => update({ fontSize }, 'font-size')}
      />
      <ColorSwatch
        label={t('design_text_color', 'Text color')}
        value={element.fill}
        onChange={(fill) => update({ fill }, 'fill')}
      />
      <div className="shrink-0 flex gap-[2px]">
        <ToolButton
          label={t('design_bold', 'Bold')}
          active={element.bold}
          onClick={() => update({ bold: !element.bold })}
        >
          <DesignIcon name="bold" />
        </ToolButton>
        <ToolButton
          label={t('design_italic', 'Italic')}
          active={element.italic}
          onClick={() => update({ italic: !element.italic })}
        >
          <DesignIcon name="italic" />
        </ToolButton>
        <ToolButton
          label={t('design_underline', 'Underline')}
          active={element.underline}
          onClick={() => update({ underline: !element.underline })}
        >
          <DesignIcon name="underline" />
        </ToolButton>
      </div>
      <ToolButton
        label={t('design_align', 'Text alignment')}
        onClick={() =>
          update({
            align:
              ALIGNMENTS[
                (ALIGNMENTS.indexOf(element.align) + 1) % ALIGNMENTS.length
              ],
          })
        }
      >
        <DesignIcon
          name={
            element.align === 'left'
              ? 'alignLeft'
              : element.align === 'right'
              ? 'alignRight'
              : 'alignCenter'
          }
        />
      </ToolButton>
    </>
  );
};

// layer order, copy and delete of the selection, floating over the canvas
export const SelectionActions: FC = () => {
  const t = useT();
  const {
    selected,
    isFirst,
    isLast,
    removeElement,
    duplicateElement,
    moveElement,
  } = useDesignStore(
    useShallow((state) => {
      const index = state.design.elements.findIndex(
        (p) => p.id === state.selectedId
      );
      return {
        selected: state.design.elements[index],
        isFirst: index <= 0,
        isLast: index === state.design.elements.length - 1,
        removeElement: state.removeElement,
        duplicateElement: state.duplicateElement,
        moveElement: state.moveElement,
      };
    })
  );

  if (!selected) {
    return null;
  }

  return (
    <div className="absolute bottom-[12px] start-[12px] flex items-center gap-[2px] p-[4px] rounded-[8px] bg-newBgColorInner border border-newTableBorder">
      <ToolButton
        label={t('design_bring_forward', 'Bring forward')}
        disabled={isLast}
        onClick={() => moveElement(selected.id, 1)}
      >
        <DesignIcon name="forward" />
      </ToolButton>
      <ToolButton
        label={t('design_send_backward', 'Send backward')}
        disabled={isFirst}
        onClick={() => moveElement(selected.id, -1)}
      >
        <DesignIcon name="backward" />
      </ToolButton>
      <ToolButton
        label={t('duplicate', 'Duplicate')}
        onClick={() => duplicateElement(selected.id)}
      >
        <DesignIcon name="duplicate" />
      </ToolButton>
      <ToolButton
        label={t('delete', 'Delete')}
        onClick={() => removeElement(selected.id)}
      >
        <TrashIcon size={18} />
      </ToolButton>
    </div>
  );
};

export const DesignToolbar: FC<{ children: ReactNode }> = ({ children }) => {
  const t = useT();
  const { selected, canUndo, canRedo, undo, redo, updateElement } =
    useDesignStore(
      useShallow((state) => ({
        selected: state.design.elements.find((p) => p.id === state.selectedId),
        canUndo: !!state.past.length,
        canRedo: !!state.future.length,
        undo: state.undo,
        redo: state.redo,
        updateElement: state.updateElement,
      }))
    );

  // one undo step per control while it is being dragged or typed in
  const update = (attrs: Partial<DesignElement>, key?: string) =>
    updateElement(selected.id, attrs, key && `${selected.id}-${key}`);

  return (
    <div className="shrink-0 h-[56px] flex items-center gap-[8px] px-[12px] border-b border-newTableBorder">
      <div className="shrink-0 flex gap-[2px]">
        <ToolButton
          label={t('design_undo', 'Undo')}
          disabled={!canUndo}
          onClick={undo}
        >
          <DesignIcon name="undo" />
        </ToolButton>
        <ToolButton
          label={t('design_redo', 'Redo')}
          disabled={!canRedo}
          onClick={redo}
        >
          <DesignIcon name="redo" />
        </ToolButton>
      </div>
      <Divider />
      {/* a constant height, so selecting never moves the canvas */}
      <div className="flex-1 min-w-0 h-full flex items-center gap-[8px] overflow-x-auto scrollbar-thin scrollbar-thumb-newColColor scrollbar-track-transparent">
        {!selected && (
          <div className="min-w-0 text-[13px] text-textItemBlur truncate">
            {t(
              'design_select_hint',
              'Select something on the canvas to change it'
            )}
          </div>
        )}
        {selected?.type === 'text' && (
          <TextControls element={selected} update={update} />
        )}
        {(selected?.type === 'rect' || selected?.type === 'ellipse') && (
          <ColorSwatch
            label={t('design_fill_color', 'Fill color')}
            value={selected.fill}
            onChange={(fill) => update({ fill }, 'fill')}
          />
        )}
        {selected?.type === 'line' && (
          <>
            <ColorSwatch
              label={t('design_line_color', 'Line color')}
              value={selected.stroke}
              onChange={(stroke) => update({ stroke }, 'stroke')}
            />
            <NumberField
              label={t('design_line_width', 'Line width')}
              value={selected.strokeWidth}
              min={1}
              max={200}
              onChange={(strokeWidth) =>
                update({ strokeWidth }, 'stroke-width')
              }
            />
          </>
        )}
      </div>
      {children}
    </div>
  );
};
