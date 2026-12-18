/** `accessCodes/{CODE}`: lets people into the app. Written by the platform admin. */
export interface AccessCode {
  code: string;
  /** For the platform admin, e.g. who it was sent to. */
  label: string;
  maxUses: number;
  uses: number;
  active: boolean;
  createdAt: number;
}

/** `access/{uid}`: someone who used a code. */
export interface AccessEntry {
  uid: string;
  /** The code they used. */
  code: string;
  name: string;
  createdAt: number;
  /** Set by the platform admin. The entry stays, so the code can't be used again. */
  blocked: boolean;
}

export type AccessState = 'yes' | 'no' | 'blocked';

/** Longer than a league's code, so they are not mixed up. */
export const ACCESS_CODE_LENGTH = 8;
export const ACCESS_LABEL_MAX = 40;
export const ACCESS_NAME_MAX = 100;
export const ACCESS_MAX_USES = 500;

/** A whole number from 1 to 500, and not below the people already in (same as the rules). */
export function validMaxUses(value: number, uses = 0): boolean {
  return Number.isInteger(value) && value >= Math.max(1, uses) && value <= ACCESS_MAX_USES;
}
