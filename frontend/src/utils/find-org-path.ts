import { OrgTree } from '@data-contracts/backend/data-contracts';

/** Communication channels are set on department level (förvaltning/bolag) and apply to every unit below it. */
export const DEPARTMENT_TREE_LEVEL = 2;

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

/** Returns the department (level 2) that the given organization belongs to, which is the organization itself if it is a department. */
export const findDepartment = (orgTrees: OrgTree[], orgNumber: number): OrgTree | undefined =>
  findOrgPath(orgTrees, orgNumber).find((org) => org.treeLevel === DEPARTMENT_TREE_LEVEL);
