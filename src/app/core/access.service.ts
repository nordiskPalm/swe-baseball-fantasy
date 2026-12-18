import { Injectable, inject } from '@angular/core';
import type { Timestamp } from 'firebase/firestore';
import {
  ACCESS_CODE_LENGTH,
  ACCESS_NAME_MAX,
  AccessCode,
  AccessEntry,
  AccessState,
} from '../models/access';
import { randomJoinCode } from '../models/league';
import { FirestoreLoader } from './firebase';

export type AccessProblem = 'notFound' | 'off' | 'full' | 'failed';

/** Why a code could not be used. */
export class AccessError extends Error {
  constructor(readonly problem: AccessProblem) {
    super(problem);
  }
}

/**
 * Who may join and create leagues: people who used an app code (Milestone 9). The security
 * rules enforce it; this tells the pages what to show.
 */
@Injectable({ providedIn: 'root' })
export class AccessService {
  private readonly firestore = inject(FirestoreLoader);
  /** Users known to have access, so that it is read once. */
  private readonly known = new Set<string>();

  /** 1 read, until the user has access. The platform admin always has it (see the rules). */
  async check(uid: string): Promise<AccessState> {
    if (this.known.has(uid)) return 'yes';
    const { db, sdk } = await this.firestore.load();
    const snap = await sdk.getDoc(sdk.doc(db, 'access', uid));
    if (!snap.exists()) return 'no';
    if (snap.get('blocked')) return 'blocked';
    this.known.add(uid);
    return 'yes';
  }

  /**
   * Uses a code: creates `access/{uid}` and counts the use in one batch. An increment, so
   * two people can use the code at the same time.
   */
  async redeem(code: string, uid: string, name: string): Promise<void> {
    const { db, sdk } = await this.firestore.load();
    const ref = sdk.doc(db, 'accessCodes', code);
    try {
      const saved = await sdk.getDoc(ref);
      if (!saved.exists()) throw new AccessError('notFound');
      if (!saved.get('active')) throw new AccessError('off');
      if (saved.get('uses') >= saved.get('maxUses')) throw new AccessError('full');
      const batch = sdk.writeBatch(db);
      batch.set(sdk.doc(db, 'access', uid), {
        code,
        name: name.trim().slice(0, ACCESS_NAME_MAX),
        createdAt: sdk.serverTimestamp(),
      });
      batch.update(ref, { uses: sdk.increment(1) });
      await batch.commit();
    } catch (err) {
      if (err instanceof AccessError) throw err;
      console.error('Using the app code failed', err);
      throw new AccessError('failed');
    }
    this.known.add(uid);
  }

  /** Platform admin: every code, newest first (1 read each). */
  async loadCodes(): Promise<AccessCode[]> {
    const { db, sdk } = await this.firestore.load();
    const snap = await sdk.getDocs(sdk.collection(db, 'accessCodes'));
    return snap.docs
      .map((d) => ({
        ...(d.data() as AccessCode),
        code: d.id,
        createdAt: millis(d.get('createdAt')),
      }))
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  /** Platform admin: a new code, ready to use. */
  async createCode(label: string, maxUses: number): Promise<string> {
    const { db, sdk } = await this.firestore.load();
    const code = randomJoinCode(ACCESS_CODE_LENGTH);
    await sdk.setDoc(sdk.doc(db, 'accessCodes', code), {
      ...{ label: label.trim(), maxUses, uses: 0, active: true },
      createdAt: sdk.serverTimestamp(),
    });
    return code;
  }

  /** Platform admin: turns a code off or on, or changes its limit. */
  async updateCode(
    code: string,
    change: Partial<Pick<AccessCode, 'active' | 'maxUses'>>,
  ): Promise<void> {
    const { db, sdk } = await this.firestore.load();
    await sdk.updateDoc(sdk.doc(db, 'accessCodes', code), change);
  }

  /** Platform admin: everyone who used a code, newest first (1 read each). */
  async loadPeople(): Promise<AccessEntry[]> {
    const { db, sdk } = await this.firestore.load();
    const snap = await sdk.getDocs(sdk.collection(db, 'access'));
    return snap.docs
      .map((d) => ({
        uid: d.id,
        code: d.get('code') as string,
        name: d.get('name') as string,
        createdAt: millis(d.get('createdAt')),
        blocked: !!d.get('blocked'),
      }))
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  /** Platform admin: takes someone's access away, or gives it back. */
  async setBlocked(uid: string, blocked: boolean): Promise<void> {
    const { db, sdk } = await this.firestore.load();
    await sdk.updateDoc(sdk.doc(db, 'access', uid), { blocked });
  }
}

function millis(time: unknown): number {
  return (time as Timestamp | null | undefined)?.toMillis() ?? 0;
}
