import { OrgTree } from '@data-contracts/backend/data-contracts';

/** Returns the organizations from the root of the tree down to the given organization, or an empty list if it is not found. */
export const findOrgPath = (orgTrees: OrgTree[], orgNumber: number): OrgTree[] => {
  for (const org of orgTrees) {
    if (org.orgId === orgNumber) {
      return [org];
    }
    const childPath = findOrgPath(org.organizations ?? [], orgNumber);
    if (childPath.length > 0) {
      return [org, ...childPath];
    }
  }
  return [];
};

/**
 * Returns the department (level 2, förvaltning/bolag) that the given organization belongs to,
 * which is the organization itself if it is a department.
 */
export const findDepartment = (orgTrees: OrgTree[], orgNumber: number): OrgTree | undefined =>
  findOrgPath(orgTrees, orgNumber).find((org) => org.treeLevel === 2);
