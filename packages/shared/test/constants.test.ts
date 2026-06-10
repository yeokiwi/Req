import { describe, expect, it } from 'vitest';
import { canTransition, formatReqKey, parseReqKey, roleAtLeast } from '../src/constants.js';

describe('status transitions', () => {
  it('allows the forward lifecycle', () => {
    expect(canTransition('DRAFT', 'APPROVED')).toBe(true);
    expect(canTransition('APPROVED', 'IMPLEMENTED')).toBe(true);
    expect(canTransition('IMPLEMENTED', 'VERIFIED')).toBe(true);
  });
  it('allows one step backward and obsolete/reactivate', () => {
    expect(canTransition('APPROVED', 'DRAFT')).toBe(true);
    expect(canTransition('VERIFIED', 'IMPLEMENTED')).toBe(true);
    expect(canTransition('VERIFIED', 'OBSOLETE')).toBe(true);
    expect(canTransition('OBSOLETE', 'DRAFT')).toBe(true);
  });
  it('rejects skipping states', () => {
    expect(canTransition('DRAFT', 'VERIFIED')).toBe(false);
    expect(canTransition('DRAFT', 'IMPLEMENTED')).toBe(false);
    expect(canTransition('VERIFIED', 'DRAFT')).toBe(false);
  });
  it('same status is a no-op transition', () => {
    expect(canTransition('DRAFT', 'DRAFT')).toBe(true);
  });
});

describe('keys', () => {
  it('formats with zero padding that grows past 999', () => {
    expect(formatReqKey('REQ', 7)).toBe('REQ-007');
    expect(formatReqKey('REQ', 1234)).toBe('REQ-1234');
  });
  it('parses display keys', () => {
    expect(parseReqKey('REQ-042')).toEqual({ prefix: 'REQ', keyNumber: 42 });
    expect(parseReqKey('req-042')).toEqual({ prefix: 'REQ', keyNumber: 42 });
    expect(parseReqKey('not a key')).toBeNull();
  });
});

describe('roles', () => {
  it('orders viewer < editor < admin', () => {
    expect(roleAtLeast('ADMIN', 'EDITOR')).toBe(true);
    expect(roleAtLeast('EDITOR', 'EDITOR')).toBe(true);
    expect(roleAtLeast('VIEWER', 'EDITOR')).toBe(false);
  });
});
