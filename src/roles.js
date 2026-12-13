export const canAdminEdit=role=>role==='admin';
export const canEditMatchTeam=role=>['admin','coach','captain'].includes(role);
