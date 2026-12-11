'use client';

import { create } from 'zustand';
import { makeId } from '@gitroom/nestjs-libraries/services/make.is';

interface DesignElementBase {
  id: string;
  x: number;
  y: number;
  rotation: number;
  // AI images keep their credit, so the saved media points at it
  creditId?: string;
}

export interface DesignTextElement extends DesignElementBase {
  type: 'text';
  text: string;
  width: number;
  fontFamily: string;
  fontSize: number;
  fill: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  align: 'left' | 'center' | 'right';
}

export interface DesignImageElement extends DesignElementBase {
  type: 'image';
  src: string;
  width: number;
  height: number;
}

// rectangles are placed by their top left corner, ellipses by their center
export interface DesignShapeElement extends DesignElementBase {
  type: 'rect' | 'ellipse';
  width: number;
  height: number;
  fill: string;
}

export interface DesignLineElement extends DesignElementBase {
  type: 'line';
  width: number;
  stroke: string;
  strokeWidth: number;
}

export type DesignElement =
  | DesignTextElement
  | DesignImageElement
  | DesignShapeElement
  | DesignLineElement;

export interface Design {
  width: number;
  height: number;
  background: string;
  backgroundImage?: { src: string; creditId?: string };
  elements: DesignElement[];
}

interface DesignStoreState {
  design: Design;
  past: Design[];
  future: Design[];
  selectedId?: string;
  // a burst of changes from one control (typing a size, dragging a color)
  // is a single undo step
  lastChange?: { key: string; at: number };
  reset: (size?: { width: number; height: number }) => void;
  change: (recipe: (design: Design) => Design, key?: string) => void;
  undo: () => void;
  redo: () => void;
  select: (id?: string) => void;
  addElement: (element: DesignElement) => void;
  addImage: (src: string, creditId?: string) => Promise<void>;
  updateElement: (
    id: string,
    attrs: Partial<DesignElement>,
    key?: string
  ) => void;
  removeElement: (id: string) => void;
  duplicateElement: (id: string) => void;
  moveElement: (id: string, direction: 1 | -1) => void;
  setBackgroundImage: (src?: string, creditId?: string) => Promise<void>;
}

const HISTORY_LIMIT = 100;

const blankDesign = (width = 540, height = 675): Design => ({
  width,
  height,
  background: '#ffffff',
  elements: [],
});

// the export reads the canvas back, which the browser only allows for images
// served with CORS, so an image that can't be read is refused before it is used
export const loadDesignImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new window.Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });

export const useDesignStore = create<DesignStoreState>()((set, get) => ({
  design: blankDesign(),
  past: [],
  future: [],
  reset: (size) =>
    set({
      design: blankDesign(size?.width, size?.height),
      past: [],
      future: [],
      selectedId: undefined,
      lastChange: undefined,
    }),
  change: (recipe, key) =>
    set((state) => {
      const design = recipe(state.design);
      if (design === state.design) {
        return state;
      }
      const at = Date.now();
      const merge =
        !!key &&
        state.lastChange?.key === key &&
        at - state.lastChange.at < 1000;
      return {
        design,
        past: merge
          ? state.past
          : [...state.past, state.design].slice(-HISTORY_LIMIT),
        future: [],
        lastChange: key ? { key, at } : undefined,
      };
    }),
  undo: () =>
    set((state) => {
      if (!state.past.length) {
        return state;
      }
      const design = state.past[state.past.length - 1];
      return {
        design,
        past: state.past.slice(0, -1),
        future: [state.design, ...state.future],
        lastChange: undefined,
        selectedId: design.elements.some((p) => p.id === state.selectedId)
          ? state.selectedId
          : undefined,
      };
    }),
  redo: () =>
    set((state) => {
      if (!state.future.length) {
        return state;
      }
      const [design, ...future] = state.future;
      return {
        design,
        past: [...state.past, state.design],
        future,
        lastChange: undefined,
        selectedId: design.elements.some((p) => p.id === state.selectedId)
          ? state.selectedId
          : undefined,
      };
    }),
  select: (id) => set({ selectedId: id }),
  addElement: (element) => {
    get().change((design) => ({
      ...design,
      elements: [...design.elements, element],
    }));
    set({ selectedId: element.id });
  },
  addImage: async (src, creditId) => {
    const image = await loadDesignImage(src);
    const { design, addElement } = get();
    const naturalWidth = image.naturalWidth || design.width;
    const naturalHeight = image.naturalHeight || design.height;
    const scale = Math.min(
      1,
      (design.width * 0.8) / naturalWidth,
      (design.height * 0.8) / naturalHeight
    );
    const width = naturalWidth * scale;
    const height = naturalHeight * scale;
    addElement({
      id: makeId(10),
      type: 'image',
      src,
      creditId,
      x: (design.width - width) / 2,
      y: (design.height - height) / 2,
      width,
      height,
      rotation: 0,
    });
  },
  updateElement: (id, attrs, key) =>
    get().change(
      (design) => ({
        ...design,
        elements: design.elements.map((element) =>
          element.id === id
            ? ({ ...element, ...attrs } as DesignElement)
            : element
        ),
      }),
      key
    ),
  removeElement: (id) => {
    get().change((design) => ({
      ...design,
      elements: design.elements.filter((element) => element.id !== id),
    }));
    set((state) =>
      state.selectedId === id ? { selectedId: undefined } : state
    );
  },
  duplicateElement: (id) => {
    const element = get().design.elements.find((p) => p.id === id);
    if (!element) {
      return;
    }
    const copy = {
      ...element,
      id: makeId(10),
      x: element.x + 20,
      y: element.y + 20,
    };
    get().change((design) => {
      const index = design.elements.indexOf(element);
      return {
        ...design,
        elements: [
          ...design.elements.slice(0, index + 1),
          copy,
          ...design.elements.slice(index + 1),
        ],
      };
    });
    set({ selectedId: copy.id });
  },
  moveElement: (id, direction) =>
    get().change((design) => {
      const index = design.elements.findIndex((p) => p.id === id);
      const target = index + direction;
      if (index === -1 || target < 0 || target >= design.elements.length) {
        return design;
      }
      const elements = [...design.elements];
      [elements[index], elements[target]] = [elements[target], elements[index]];
      return { ...design, elements };
    }),
  setBackgroundImage: async (src, creditId) => {
    if (src) {
      await loadDesignImage(src);
    }
    get().change((design) => ({
      ...design,
      backgroundImage: src ? { src, creditId } : undefined,
    }));
  },
}));
