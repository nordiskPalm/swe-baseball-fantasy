import type { Firestore } from 'firebase/firestore';
import { Ownership, TeamWithId, ownershipSync } from './roster';

/** Firestore allows at most 500 writes per batch. */
const BATCH_LIMIT = 450;

/**
 * Makes `leagues/{id}/ownership` match every current roster: 1 read per owned player and a
 * write per difference. For a league admin (when the transfer phases change) or the
 * platform admin. Don't run it while owners can swap players.
 */
export async function syncLeagueOwnership(
  { db, sdk }: { db: Firestore; sdk: typeof import('firebase/firestore') },
  leagueId: string,
  teams: TeamWithId[],
): Promise<{ ownership: Map<string, Ownership>; set: number; removed: number }> {
  const snap = await sdk.getDocs(sdk.collection(db, 'leagues', leagueId, 'ownership'));
  const ownership = new Map(snap.docs.map((d) => [d.id, d.data() as Ownership]));
  const { set, remove } = ownershipSync(teams, ownership);
  const changes: [string, Ownership | null][] = [
    ...set,
    ...remove.map((id): [string, null] => [id, null]),
  ];
  for (let i = 0; i < changes.length; i += BATCH_LIMIT) {
    const batch = sdk.writeBatch(db);
    for (const [id, owner] of changes.slice(i, i + BATCH_LIMIT)) {
      const ref = sdk.doc(db, 'leagues', leagueId, 'ownership', id);
      if (owner) batch.set(ref, owner);
      else batch.delete(ref);
    }
    await batch.commit();
  }
  for (const [id, owner] of changes) {
    if (owner) ownership.set(id, owner);
    else ownership.delete(id);
  }
  return { ownership, set: set.length, removed: remove.length };
}
