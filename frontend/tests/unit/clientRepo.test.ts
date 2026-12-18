import { describe, expect, it } from 'vitest';
import {
  archiveClientOffline,
  createClientOffline,
  updateClientOffline
} from '../../src/offline/clientRepo';
import { ZivantaTenantDb } from '../../src/offline/db';

describe('clientRepo offline transactional persistence', () => {
  it('atomically creates client + outbox op and coalesces pending CREATE edits', async () => {
    const db = new ZivantaTenantDb('comp-1', 'user-1');

    const created = await createClientOffline(db, 'comp-1', {
      name: 'Precision Gauge Co',
      stateCode: '07',
      contacts: [{ id: 'c1', name: 'Amit', isPrimary: true }],
      addresses: []
    });

    expect(created.syncState).toBe('PENDING');
    expect(await db.clients.count()).toBe(1);
    const opsAfterCreate = await db.outbox.toArray();
    expect(opsAfterCreate).toHaveLength(1);
    expect(opsAfterCreate[0].action).toBe('CREATE');

    const updated = await updateClientOffline(db, created.id, {
      name: 'Precision Gauge Co Updated',
      stateCode: '07',
      contacts: [{ id: 'c1', name: 'Amit', isPrimary: true }],
      addresses: []
    });

    expect(updated.name).toBe('Precision Gauge Co Updated');
    const opsAfterEdit = await db.outbox.toArray();
    // Safe coalescing of unsynced CREATE draft
    expect(opsAfterEdit).toHaveLength(1);
    expect(opsAfterEdit[0].payload.name).toBe('Precision Gauge Co Updated');

    await archiveClientOffline(db, created.id);
    const archived = await db.clients.get(created.id);
    expect(archived?.status).toBe('ARCHIVED');
    expect(await db.outbox.count()).toBe(2);

    db.close();
  });
});
