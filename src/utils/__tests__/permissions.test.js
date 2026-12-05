import { describe, expect, it } from 'vitest';
import { canAccess } from '../permissions';

describe('estate permission checks', () => {
  it('grants active owners access to all modules and actions', () => {
    expect(canAccess({ role: 'owner', is_active: true }, 'payments', 'delete')).toBe(true);
  });

  it('requires an explicit module action for staff accounts', () => {
    const profile = {
      role: 'manager',
      is_active: true,
      permissions: { attendance: { view: true, add: true } },
    };

    expect(canAccess(profile, 'attendance', 'add')).toBe(true);
    expect(canAccess(profile, 'attendance', 'delete')).toBe(false);
    expect(canAccess(profile, 'payments', 'view')).toBe(false);
  });

  it('denies inactive accounts even when their role would otherwise allow access', () => {
    expect(canAccess({ role: 'owner', is_active: false }, 'dashboard')).toBe(false);
  });

  it('checks salary adjustment separately from attendance editing', () => {
    const profile = {
      role: 'user',
      is_active: true,
      permissions: { attendance: { edit: true, adjust_salary: false } },
    };

    expect(canAccess(profile, 'attendance', 'edit')).toBe(true);
    expect(canAccess(profile, 'attendance', 'adjust_salary')).toBe(false);
  });
});
