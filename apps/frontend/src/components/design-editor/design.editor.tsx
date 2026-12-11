'use client';

import {
  FC,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import Konva from 'konva';
import { useHotkeys } from 'react-hotkeys-hook';
import { Button } from '@gitroom/react/form/button';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useLaunchStore } from '@gitroom/frontend/components/new-launch/store';
import {
  Design,
  useDesignStore,
} from '@gitroom/frontend/components/design-editor/design.store';
import { DesignCanvas } from '@gitroom/frontend/components/design-editor/design.canvas';
import { DesignToolbar } from '@gitroom/frontend/components/design-editor/design.toolbar';
import { DesignPanels } from '@gitroom/frontend/components/design-editor/design.panels';

// the design is drawn zoomed on screen, the file gets its real pixels
const exportDesign = (artboard: Konva.Group, design: Design) => {
  const position = artboard.position();
  const scale = artboard.scaleX();
  artboard.setAttrs({ x: 0, y: 0, scaleX: 1, scaleY: 1 });
  let canvas: HTMLCanvasElement;
  try {
    canvas = artboard.toCanvas({
      x: 0,
      y: 0,
      width: design.width,
      height: design.height,
      pixelRatio: 1,
    });
  } finally {
    artboard.setAttrs({ ...position, scaleX: scale, scaleY: scale });
  }
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Empty design'))),
      'image/png'
    )
  );
};

const DesignEditor: FC<{
  setMedia: (params: { id: string; path: string }[]) => void;
  type?: 'image' | 'video';
  closeModal: () => void;
  width?: number;
  height?: number;
}> = (props) => {
  const { setMedia, closeModal, width, height } = props;
  const t = useT();
  const fetch = useFetch();
  const toaster = useToaster();
  const rootRef = useRef<HTMLDivElement>(null);
  const artboardRef = useRef<Konva.Group>(null);
  const [saving, setSaving] = useState(false);
  const reset = useDesignStore((state) => state.reset);
  const setActivateExitButton = useLaunchStore((e) => e.setActivateExitButton);

  useEffect(() => {
    setActivateExitButton(false);
    return () => {
      setActivateExitButton(true);
    };
  }, [setActivateExitButton]);

  useLayoutEffect(() => {
    reset({ width: width || 540, height: height || 675 });
    return () => {
      reset();
    };
  }, [reset, width, height]);

  // matched on the typed character, so the shortcuts follow the keyboard
  // layout (Ctrl+Z is not on the same key in AZERTY)
  useHotkeys(
    '*',
    (event) => {
      const state = useDesignStore.getState();
      const key = event.key.toLowerCase();
      if (event.altKey) {
        return;
      }
      if (event.metaKey || event.ctrlKey) {
        const action =
          key === 'z'
            ? event.shiftKey
              ? state.redo
              : state.undo
            : key === 'y'
            ? state.redo
            : key === 'd' && state.selectedId
            ? () => state.duplicateElement(state.selectedId)
            : undefined;
        if (action) {
          event.preventDefault();
          action();
        }
        return;
      }
      const selected = state.design.elements.find(
        (p) => p.id === state.selectedId
      );
      if (!selected) {
        return;
      }
      if (key === 'delete' || key === 'backspace') {
        event.preventDefault();
        state.removeElement(selected.id);
        return;
      }
      const step = event.shiftKey ? 10 : 1;
      const move = {
        arrowup: [0, -step],
        arrowdown: [0, step],
        arrowleft: [-step, 0],
        arrowright: [step, 0],
      }[key];
      if (move) {
        event.preventDefault();
        state.updateElement(
          selected.id,
          { x: selected.x + move[0], y: selected.y + move[1] },
          `${selected.id}-nudge`
        );
      }
    },
    {
      // not while typing in another dialog, or while one covers the editor
      // (the media library opened from it)
      ignoreEventWhen: (event) => {
        const root = rootRef.current;
        if (
          !root ||
          (event.target !== document.body &&
            !root.contains(event.target as Node))
        ) {
          return true;
        }
        const rect = root.getBoundingClientRect();
        return !root.contains(
          document.elementFromPoint(
            rect.left + rect.width / 2,
            rect.top + rect.height / 2
          )
        );
      },
    }
  );

  const saveDesign = useCallback(async () => {
    const { design } = useDesignStore.getState();
    setSaving(true);
    try {
      const blob = await exportDesign(artboardRef.current!, design);
      const formData = new FormData();
      formData.append('file', blob, 'media.png');
      // the AI images still in the design, so their credits point at the saved media
      const creditIds = [
        ...new Set(
          [
            design.backgroundImage?.creditId,
            ...design.elements.map((element) => element.creditId),
          ].filter(Boolean)
        ),
      ];
      if (creditIds.length) {
        formData.append('creditIds', creditIds.join(','));
      }
      const response = await fetch('/media/upload-simple', {
        method: 'POST',
        body: formData,
      });
      if (!response.ok) {
        throw new Error('The design was not uploaded');
      }
      const data = await response.json();
      setMedia([
        {
          id: data.id,
          path: data.path,
        },
      ]);
      closeModal();
    } catch {
      setSaving(false);
      toaster.show(
        t('design_save_failed', "The design couldn't be saved. Try again."),
        'warning'
      );
    }
  }, [setMedia, closeModal, fetch, toaster, t]);

  return (
    <div
      ref={rootRef}
      className="flex flex-1 min-h-[480px] h-[min(720px,calc(100vh-220px))] rounded-[12px] overflow-hidden border border-newTableBorder bg-newBgColorInner text-textColor whitespace-normal"
    >
      <DesignPanels />
      <div className="flex-1 min-w-0 flex flex-col">
        <DesignToolbar>
          <Button
            loading={saving}
            onClick={saveDesign}
            className="shrink-0 rounded-[8px]"
          >
            {t('use_this_media', 'Use this media')}
          </Button>
        </DesignToolbar>
        <DesignCanvas artboardRef={artboardRef} />
      </div>
    </div>
  );
};

export default DesignEditor;
