export function canAccess(profile, moduleName, action = 'view') {
  if (!profile || profile.is_active === false) return false;
  if (profile.role === 'owner' || profile.role === 'admin') return true;
  if (moduleName === 'attendance' && action === 'adjust_salary') {
    return profile.permissions?.attendance?.adjust_salary === true
      || profile.can_adjust_salary === true;
  }
  return profile.permissions?.[moduleName]?.[action] === true;
}
