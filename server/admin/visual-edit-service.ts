import { Prisma } from "@prisma/client";

import { prisma } from "@/server/infra/database/db";

export type VisualElementEdit = {
  text?: string;
  hidden?: boolean;
};

export type VisualPageEdits = Record<string, VisualElementEdit>;
export type VisualEditStore = Record<string, VisualPageEdits>;

const VISUAL_EDIT_SETTING_KEY = "workspace.visualEdits";

function normalizeElementEdit(value: unknown): VisualElementEdit | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const source = value as Partial<VisualElementEdit>;
  const edit: VisualElementEdit = {};

  if (typeof source.text === "string") {
    edit.text = source.text.slice(0, 2000);
  }

  if (typeof source.hidden === "boolean") {
    edit.hidden = source.hidden;
  }

  return Object.keys(edit).length > 0 ? edit : null;
}

function normalizeStore(value: unknown): VisualEditStore {
  if (!value || typeof value !== "object") {
    return {};
  }

  const store: VisualEditStore = {};
  const source = value as Record<string, unknown>;

  for (const [path, pageValue] of Object.entries(source)) {
    if (!path.startsWith("/") || !pageValue || typeof pageValue !== "object") {
      continue;
    }

    const pageEdits: VisualPageEdits = {};
    const sourcePage = pageValue as Record<string, unknown>;

    for (const [elementPath, editValue] of Object.entries(sourcePage)) {
      const edit = normalizeElementEdit(editValue);

      if (edit) {
        pageEdits[elementPath] = edit;
      }
    }

    if (Object.keys(pageEdits).length > 0) {
      store[path] = pageEdits;
    }
  }

  return store;
}

async function readStore() {
  const setting = await prisma.siteSetting.findUnique({
    where: {
      key: VISUAL_EDIT_SETTING_KEY
    },
    select: {
      value: true
    }
  });

  return normalizeStore(setting?.value);
}

async function writeStore(store: VisualEditStore) {
  const setting = await prisma.siteSetting.upsert({
    where: {
      key: VISUAL_EDIT_SETTING_KEY
    },
    create: {
      key: VISUAL_EDIT_SETTING_KEY,
      value: store as unknown as Prisma.InputJsonValue
    },
    update: {
      value: store as unknown as Prisma.InputJsonValue
    },
    select: {
      value: true
    }
  });

  return normalizeStore(setting.value);
}

export async function getVisualPageEdits(path: string) {
  const store = await readStore();
  return store[path] ?? {};
}

export async function upsertVisualElementEdit(input: {
  path: string;
  elementPath: string;
  edit: VisualElementEdit;
}) {
  const store = await readStore();
  const pageEdits = store[input.path] ?? {};
  const currentEdit = pageEdits[input.elementPath] ?? {};
  const nextEdit = normalizeElementEdit({
    ...currentEdit,
    ...input.edit
  });

  if (nextEdit) {
    pageEdits[input.elementPath] = nextEdit;
    store[input.path] = pageEdits;
  }

  await writeStore(store);
  return store[input.path] ?? {};
}

export async function deleteVisualElementEdit(input: {
  path: string;
  elementPath?: string;
}) {
  const store = await readStore();

  if (input.elementPath) {
    const pageEdits = store[input.path] ?? {};
    delete pageEdits[input.elementPath];

    if (Object.keys(pageEdits).length === 0) {
      delete store[input.path];
    } else {
      store[input.path] = pageEdits;
    }
  } else {
    delete store[input.path];
  }

  await writeStore(store);
  return store[input.path] ?? {};
}
