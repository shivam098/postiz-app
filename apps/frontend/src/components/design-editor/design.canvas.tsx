'use client';

import {
  FC,
  RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import Konva from 'konva';
import {
  Ellipse,
  Group,
  Image as KonvaImage,
  Layer,
  Line,
  Rect,
  Stage,
  Text,
  Transformer,
} from 'react-konva';
import { useShallow } from 'zustand/react/shallow';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import {
  DesignElement,
  DesignTextElement,
  loadDesignImage,
  useDesignStore,
} from '@gitroom/frontend/components/design-editor/design.store';
import {
  DesignIcon,
  SelectionActions,
  ToolButton,
} from '@gitroom/frontend/components/design-editor/design.toolbar';
import { PlusIcon } from '@gitroom/frontend/components/ui/icons';

// leaves room for the controls floating in the bottom corners
const PADDING = 56;
const MIN_ZOOM = 0.05;
const MAX_ZOOM = 4;
const LINE_HEIGHT = 1.2;
const SELECTION_COLOR = '#612bd3';
const CORNER_ANCHORS = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
const TEXT_ANCHORS = [...CORNER_ANCHORS, 'middle-left', 'middle-right'];
const LINE_ANCHORS = ['middle-left', 'middle-right'];
const ALL_ANCHORS = [...TEXT_ANCHORS, 'top-center', 'bottom-center'];

const useDesignImage = (src?: string) => {
  const [loaded, setLoaded] = useState<{
    src: string;
    image: HTMLImageElement;
  }>();
  useEffect(() => {
    if (!src) {
      return;
    }
    let active = true;
    loadDesignImage(src).then(
      (image) => active && setLoaded({ src, image }),
      () => {}
    );
    return () => {
      active = false;
    };
  }, [src]);
  return src && loaded?.src === src ? loaded.image : undefined;
};

const setCursor = (
  event: Konva.KonvaEventObject<MouseEvent>,
  cursor: string
) => {
  const container = event.target.getStage()?.container();
  if (container) {
    container.style.cursor = cursor;
  }
};

// the transformer scales the node, the design keeps real sizes
const transformedAttrs = (
  element: DesignElement,
  node: Konva.Node
): Partial<DesignElement> => {
  const scaleX = node.scaleX();
  const scaleY = node.scaleY();
  node.scale({ x: 1, y: 1 });
  const position = { x: node.x(), y: node.y(), rotation: node.rotation() };
  switch (element.type) {
    case 'text':
      return {
        ...position,
        width: Math.max(20, node.width() * scaleX),
        fontSize: Math.max(4, Math.round(element.fontSize * scaleY)),
      };
    case 'line':
      return { ...position, width: Math.max(5, element.width * scaleX) };
    default:
      return {
        ...position,
        width: Math.max(5, element.width * scaleX),
        height: Math.max(5, element.height * scaleY),
      };
  }
};

const DesignNode: FC<{
  element: DesignElement;
  editing: boolean;
  transformer: RefObject<Konva.Transformer | null>;
  onSelect: (id: string) => void;
  onChange: (id: string, attrs: Partial<DesignElement>) => void;
  onEdit: (id: string) => void;
}> = ({ element, editing, transformer, onSelect, onChange, onEdit }) => {
  const image = useDesignImage(
    element.type === 'image' ? element.src : undefined
  );
  const common = {
    id: element.id,
    x: element.x,
    y: element.y,
    rotation: element.rotation,
    draggable: true,
    onMouseDown: () => onSelect(element.id),
    onTouchStart: () => onSelect(element.id),
    onMouseEnter: (event: Konva.KonvaEventObject<MouseEvent>) =>
      setCursor(event, 'move'),
    onMouseLeave: (event: Konva.KonvaEventObject<MouseEvent>) =>
      setCursor(event, ''),
    onDragEnd: (event: Konva.KonvaEventObject<DragEvent>) =>
      onChange(element.id, { x: event.target.x(), y: event.target.y() }),
    onTransformEnd: (event: Konva.KonvaEventObject<Event>) =>
      onChange(element.id, transformedAttrs(element, event.target)),
  };

  switch (element.type) {
    case 'text':
      return (
        <Text
          {...common}
          visible={!editing}
          text={element.text}
          width={element.width}
          fontSize={element.fontSize}
          fontFamily={element.fontFamily}
          fontStyle={
            [element.italic && 'italic', element.bold && 'bold']
              .filter(Boolean)
              .join(' ') || 'normal'
          }
          textDecoration={element.underline ? 'underline' : ''}
          align={element.align}
          fill={element.fill}
          lineHeight={LINE_HEIGHT}
          onDblClick={() => onEdit(element.id)}
          onDblTap={() => onEdit(element.id)}
          onTransform={(event) => {
            // the side handles change where the text wraps, not its size
            const anchor = transformer.current?.getActiveAnchor();
            if (anchor === 'middle-left' || anchor === 'middle-right') {
              const node = event.target;
              node.setAttrs({
                width: Math.max(20, node.width() * node.scaleX()),
                scaleX: 1,
                scaleY: 1,
              });
            }
          }}
        />
      );
    case 'image':
      return (
        <KonvaImage
          {...common}
          image={image}
          width={element.width}
          height={element.height}
        />
      );
    case 'rect':
      return (
        <Rect
          {...common}
          width={element.width}
          height={element.height}
          fill={element.fill}
        />
      );
    case 'ellipse':
      return (
        <Ellipse
          {...common}
          radiusX={element.width / 2}
          radiusY={element.height / 2}
          fill={element.fill}
        />
      );
    case 'line':
      return (
        <Line
          {...common}
          points={[0, 0, element.width, 0]}
          stroke={element.stroke}
          strokeWidth={element.strokeWidth}
          lineCap="round"
          hitStrokeWidth={Math.max(20, element.strokeWidth)}
        />
      );
  }
};

const BackgroundImage: FC<{ src: string; width: number; height: number }> = ({
  src,
  width,
  height,
}) => {
  const image = useDesignImage(src);
  if (!image) {
    return null;
  }
  // covers the whole design, like object-fit: cover
  const scale = Math.max(
    width / (image.naturalWidth || width),
    height / (image.naturalHeight || height)
  );
  const imageWidth = (image.naturalWidth || width) * scale;
  const imageHeight = (image.naturalHeight || height) * scale;
  return (
    <KonvaImage
      image={image}
      listening={false}
      x={(width - imageWidth) / 2}
      y={(height - imageHeight) / 2}
      width={imageWidth}
      height={imageHeight}
    />
  );
};

const TextEditor: FC<{
  element: DesignTextElement;
  scale: number;
  left: number;
  top: number;
  // nothing when the edit is cancelled
  onDone: (text?: string) => void;
}> = ({ element, scale, left, top, onDone }) => {
  const ref = useRef<HTMLTextAreaElement>(null);
  const cancelled = useRef(false);
  const resize = useCallback(() => {
    const textarea = ref.current;
    if (!textarea) {
      return;
    }
    textarea.style.height = 'auto';
    textarea.style.height = `${textarea.scrollHeight}px`;
  }, []);

  useLayoutEffect(resize, [resize, scale]);
  useLayoutEffect(() => {
    ref.current?.focus({ preventScroll: true });
    ref.current?.select();
  }, []);

  return (
    <textarea
      ref={ref}
      rows={1}
      defaultValue={element.text}
      spellCheck={false}
      onInput={resize}
      onBlur={(event) =>
        onDone(cancelled.current ? undefined : event.currentTarget.value)
      }
      onKeyDown={(event) => {
        // Enter and Escape also confirm or cancel an input method's word
        if (event.nativeEvent.isComposing || event.keyCode === 229) {
          return;
        }
        if (event.key === 'Escape') {
          cancelled.current = true;
          event.currentTarget.blur();
        }
        if (event.key === 'Enter' && !event.shiftKey) {
          event.preventDefault();
          event.currentTarget.blur();
        }
      }}
      className="absolute m-0 p-0 border-0 resize-none overflow-hidden bg-transparent shadow-[0_0_0_1px_#612bd3]"
      style={{
        left,
        top,
        width: element.width * scale,
        fontSize: element.fontSize * scale,
        lineHeight: LINE_HEIGHT,
        fontFamily: element.fontFamily,
        fontWeight: element.bold ? 'bold' : 'normal',
        fontStyle: element.italic ? 'italic' : 'normal',
        textDecoration: element.underline ? 'underline' : 'none',
        textAlign: element.align,
        color: element.fill,
        transform: `rotate(${element.rotation}deg)`,
        transformOrigin: 'left top',
      }}
    />
  );
};

export const DesignCanvas: FC<{
  artboardRef: RefObject<Konva.Group | null>;
}> = ({ artboardRef }) => {
  const t = useT();
  const { design, selectedId, select, updateElement, removeElement } =
    useDesignStore(
      useShallow((state) => ({
        design: state.design,
        selectedId: state.selectedId,
        select: state.select,
        updateElement: state.updateElement,
        removeElement: state.removeElement,
      }))
    );
  const containerRef = useRef<HTMLDivElement>(null);
  const transformerRef = useRef<Konva.Transformer>(null);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  // a zoom belongs to one design size, a new size starts fitted again
  const [view, setView] = useState<{
    size: string;
    zoom: number;
    pan: { x: number; y: number };
  }>();
  const [editingId, setEditingId] = useState<string>();

  useEffect(() => {
    const container = containerRef.current!;
    const observer = new ResizeObserver(([entry]) => {
      setViewport({
        width: Math.floor(entry.contentRect.width),
        height: Math.floor(entry.contentRect.height),
      });
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const fit = Math.min(
    MAX_ZOOM,
    Math.max(
      MIN_ZOOM,
      Math.min(
        (viewport.width - PADDING * 2) / design.width,
        (viewport.height - PADDING * 2) / design.height
      )
    )
  );
  const size = `${design.width}x${design.height}`;
  const zoom = view?.size === size ? view.zoom : undefined;
  const pan = view?.size === size ? view.pan : { x: 0, y: 0 };
  const scale = zoom ?? fit;

  // a zoomed in design can be moved until its edge reaches the screen's edge
  const clampPan = (next: { x: number; y: number }, nextScale: number) => {
    const limitX = Math.max(
      0,
      (design.width * nextScale - viewport.width) / 2 + PADDING
    );
    const limitY = Math.max(
      0,
      (design.height * nextScale - viewport.height) / 2 + PADDING
    );
    return {
      x: Math.min(limitX, Math.max(-limitX, next.x)),
      y: Math.min(limitY, Math.max(-limitY, next.y)),
    };
  };

  const offset = {
    x: (viewport.width - design.width * scale) / 2 + pan.x,
    y: (viewport.height - design.height * scale) / 2 + pan.y,
  };

  const zoomTo = (
    value: number,
    point = { x: viewport.width / 2, y: viewport.height / 2 }
  ) => {
    const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
    // the point of the design under the pointer stays under it
    const designX = (point.x - offset.x) / scale;
    const designY = (point.y - offset.y) / scale;
    setView({
      size,
      zoom: next,
      pan: clampPan(
        {
          x:
            point.x -
            designX * next -
            (viewport.width - design.width * next) / 2,
          y:
            point.y -
            designY * next -
            (viewport.height - design.height * next) / 2,
        },
        next
      ),
    });
  };

  const onWheel = (event: Konva.KonvaEventObject<WheelEvent>) => {
    event.evt.preventDefault();
    if (event.evt.ctrlKey || event.evt.metaKey) {
      zoomTo(
        scale * Math.exp(-event.evt.deltaY / 300),
        event.target.getStage()?.getPointerPosition() || undefined
      );
      return;
    }
    const { deltaX, deltaY } = event.evt;
    setView((current) =>
      current?.size === size
        ? {
            ...current,
            pan: clampPan(
              { x: current.pan.x - deltaX, y: current.pan.y - deltaY },
              current.zoom
            ),
          }
        : current
    );
  };

  const onStagePointerDown = (
    event: Konva.KonvaEventObject<MouseEvent | TouchEvent>
  ) => {
    if (
      event.target === event.target.getStage() ||
      event.target.hasName('background')
    ) {
      select(undefined);
    }
  };

  const selected = design.elements.find((p) => p.id === selectedId);
  const editing = design.elements.find(
    (p): p is DesignTextElement => p.id === editingId && p.type === 'text'
  );

  useLayoutEffect(() => {
    const transformer = transformerRef.current;
    if (!transformer) {
      return;
    }
    const node =
      selectedId && selectedId !== editingId
        ? transformer.getStage()?.findOne('#' + selectedId)
        : undefined;
    transformer.nodes(node ? [node] : []);
    transformer.forceUpdate();
    transformer.getLayer()?.batchDraw();
  }, [selectedId, editingId, design, scale, offset.x, offset.y]);

  const editText = useCallback(
    (id: string) => {
      select(id);
      setEditingId(id);
    },
    [select]
  );

  const finishEditing = (text?: string) => {
    setEditingId(undefined);
    if (!editing || text === undefined || text === editing.text) {
      return;
    }
    if (!text.trim()) {
      removeElement(editing.id);
      return;
    }
    updateElement(editing.id, { text });
  };

  return (
    <div className="relative flex-1 min-h-0 bg-newBgColor select-none">
      <div ref={containerRef} className="absolute inset-0 overflow-hidden">
        {!!viewport.width && (
          <Stage
            width={viewport.width}
            height={viewport.height}
            onMouseDown={onStagePointerDown}
            onTouchStart={onStagePointerDown}
            onWheel={onWheel}
          >
            <Layer>
              <Group
                ref={artboardRef}
                x={offset.x}
                y={offset.y}
                scaleX={scale}
                scaleY={scale}
                clipX={0}
                clipY={0}
                clipWidth={design.width}
                clipHeight={design.height}
              >
                <Rect
                  name="background"
                  width={design.width}
                  height={design.height}
                  fill={design.background}
                />
                {!!design.backgroundImage && (
                  <BackgroundImage
                    src={design.backgroundImage.src}
                    width={design.width}
                    height={design.height}
                  />
                )}
                {design.elements.map((element) => (
                  <DesignNode
                    key={element.id}
                    element={element}
                    editing={element.id === editingId}
                    transformer={transformerRef}
                    onSelect={select}
                    onChange={updateElement}
                    onEdit={editText}
                  />
                ))}
              </Group>
            </Layer>
            <Layer>
              <Rect
                x={offset.x}
                y={offset.y}
                width={design.width * scale}
                height={design.height * scale}
                stroke="rgba(0, 0, 0, 0.12)"
                strokeWidth={1}
                listening={false}
              />
              <Transformer
                ref={transformerRef}
                enabledAnchors={
                  selected?.type === 'text'
                    ? TEXT_ANCHORS
                    : selected?.type === 'image'
                    ? CORNER_ANCHORS
                    : selected?.type === 'line'
                    ? LINE_ANCHORS
                    : ALL_ANCHORS
                }
                keepRatio={
                  selected?.type === 'text' || selected?.type === 'image'
                }
                flipEnabled={false}
                rotationSnaps={[0, 45, 90, 135, 180, 225, 270, 315]}
                rotationSnapTolerance={4}
                rotateAnchorOffset={24}
                anchorSize={10}
                anchorCornerRadius={2}
                anchorFill="#ffffff"
                anchorStroke={SELECTION_COLOR}
                borderStroke={SELECTION_COLOR}
                borderStrokeWidth={1.5}
                boundBoxFunc={(oldBox, newBox) =>
                  Math.abs(newBox.width) < 5 ||
                  (selected?.type !== 'line' && Math.abs(newBox.height) < 2)
                    ? oldBox
                    : newBox
                }
              />
            </Layer>
          </Stage>
        )}
        {!!editing && (
          <TextEditor
            key={editing.id}
            element={editing}
            scale={scale}
            left={offset.x + editing.x * scale}
            top={offset.y + editing.y * scale}
            onDone={finishEditing}
          />
        )}
      </div>
      <SelectionActions />
      <div className="absolute bottom-[12px] end-[12px] flex items-center gap-[2px] p-[4px] rounded-[8px] bg-newBgColorInner border border-newTableBorder text-[13px]">
        <ToolButton
          label={t('design_zoom_out', 'Zoom out')}
          disabled={scale <= MIN_ZOOM}
          onClick={() => zoomTo(scale / 1.25)}
        >
          <DesignIcon name="minus" />
        </ToolButton>
        <div className="w-[48px] text-center tabular-nums">
          {Math.round(scale * 100)}%
        </div>
        <ToolButton
          label={t('design_zoom_in', 'Zoom in')}
          disabled={scale >= MAX_ZOOM}
          onClick={() => zoomTo(scale * 1.25)}
        >
          <PlusIcon size={18} />
        </ToolButton>
        <button
          type="button"
          disabled={zoom === undefined}
          onClick={() => setView(undefined)}
          className="h-[32px] px-[10px] rounded-[6px] font-[500] hover:bg-boxHover disabled:opacity-40 disabled:pointer-events-none focus-visible:ring-2 focus-visible:ring-btnPrimary"
        >
          {t('design_zoom_fit', 'Fit')}
        </button>
      </div>
    </div>
  );
};
