// IndexedDB persistence against fake-indexeddb (a real IDB implementation running in Node).
import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { DB_VERSION, deleteScene, listScenes, loadScene, openStudio, resetToSamples, saveScene, type StudioDatabase } from '../../src/storage/db';
import { sampleScenes, titleSample } from '../../src/model/samples';
import { setPropAt } from '../../src/model/edit';

let counter = 0;
const open: StudioDatabase[] = [];
const freshName = () => `test-studio-${++counter}-${Math.random().toString(36).slice(2)}`;
async function db(name = freshName()): Promise<{ name: string; handle: StudioDatabase }> {
  const handle = await openStudio(name);
  open.push(handle);
  return { name, handle };
}

afterEach(() => {
  for (const h of open.splice(0)) h.close();
});

describe('IndexedDB scene store', () => {
  it('uses the versioned schema (one migration so far)', async () => {
    const { handle } = await db();
    expect(DB_VERSION).toBe(1);
    expect(handle.version).toBe(DB_VERSION);
    expect([...handle.objectStoreNames]).toContain('scenes');
  });

  it('keeps keyframes exactly across close and reopen of the database', async () => {
    const { name, handle } = await db();
    const edited = setPropAt(titleSample(), 'headline', 'x', 600, 12.5);
    await saveScene(handle, edited);
    handle.close();

    const reopened = await openStudio(name);
    open.push(reopened);
    const res = await loadScene(reopened, edited.id);
    expect(res?.ok).toBe(true);
    if (!res?.ok) return;
    expect(res.scene).toEqual(edited);
    const keys = res.scene.layers.find((l) => l.id === 'headline')!.keys.x!;
    expect(keys.map((k) => [k.t, k.v])).toEqual([
      [0, -340],
      [600, 12.5],
      [1200, 0],
    ]);
  });

  it('refuses to store an invalid scene and leaves the store unchanged', async () => {
    const { handle } = await db();
    const bad = { ...titleSample(), id: 'bad' };
    bad.layers = [{ ...bad.layers[1], parentId: 'missing-group' }];
    await expect(saveScene(handle, bad)).rejects.toThrow(/Refusing to save an invalid scene.*does not exist/);
    expect(await listScenes(handle)).toEqual([]);
  });

  it('lists scenes newest first, loads unknown ids as null, and deletes', async () => {
    const { handle } = await db();
    const a = { ...titleSample(), id: 'a', name: 'First' };
    const b = { ...titleSample(), id: 'b', name: 'Second' };
    await saveScene(handle, a);
    await new Promise((r) => setTimeout(r, 5));
    await saveScene(handle, b);
    expect((await listScenes(handle)).map((r) => r.id)).toEqual(['b', 'a']);
    expect(await loadScene(handle, 'nope')).toBeNull();
    await deleteScene(handle, 'b');
    expect((await listScenes(handle)).map((r) => r.id)).toEqual(['a']);
    expect(await loadScene(handle, 'b')).toBeNull();
  });

  it('reset to samples replaces every stored scene', async () => {
    const { handle } = await db();
    await saveScene(handle, { ...titleSample(), id: 'custom', name: 'Custom' });
    await resetToSamples(handle, sampleScenes());
    const ids = (await listScenes(handle)).map((r) => r.id).sort();
    expect(ids).toEqual(['sample-orbit', 'sample-title']);
    const res = await loadScene(handle, 'sample-title');
    expect(res?.ok && res.scene).toEqual(titleSample());
  });
});
