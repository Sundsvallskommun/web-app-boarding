import { APIS, MUNICIPALITY_ID } from '@/config';
import { CommunicationChannel, Organization, OrganizationCreateRequest, OrganizationUpdateRequest } from '@/data-contracts/checklist/data-contracts';
import { OrganizationTree } from '@/data-contracts/company/data-contracts';
import { HttpException } from '@/exceptions/HttpException';
import { ClientUser } from '@/interfaces/users.interface';
import { logger } from '@/utils/logger';
import { OrganizationApiResponse } from '@/responses/organization.response';
import ApiService from './api.service';

export const getOrgChildren = async (orgId: number, user): Promise<number[]> => {
  const apiService = new ApiService();
  const company = APIS.find(api => api.name === 'company');
  const data = await apiService.get<OrganizationTree>({ url: `${company.name}/${company.version}/${MUNICIPALITY_ID}/${orgId}/orgtree` }, user);
  const org = data.data;
  let children = [];
  if (org) {
    children = traverseOrgTree(org, children);
  }
  return children;
};

const traverseOrgTree = (orgTree: OrganizationTree, children: number[]) => {
  children.push(orgTree.orgId);
  if (orgTree.organizations) {
    orgTree.organizations.forEach(child => {
      traverseOrgTree(child, children);
    });
  }
  return children;
};

export interface CommunicationChannelsUpdateResult {
  /** The units that could not be updated. Empty when the department and every unit below it has the new value. */
  failed: number[];
}

const flattenOrgTree = (orgTree: OrganizationTree): OrganizationTree[] => [orgTree, ...(orgTree.organizations ?? []).flatMap(flattenOrgTree)];

const chunk = <T>(items: T[], size: number): T[][] => {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
};

const hasSameChannels = (a: CommunicationChannel[] = [], b: CommunicationChannel[] = []) =>
  a.length === b.length && a.every(channel => b.includes(channel));

/** Fetches the organizations that exist in the checklist API. Units without a row are simply left out. */
const getOrganizationsByNumbers = async (orgNumbers: number[], user: ClientUser): Promise<Organization[]> => {
  const apiService = new ApiService();
  const checklist = APIS.find(api => api.name === 'checklist');
  const getChunk = async (numbers: number[]): Promise<Organization[]> => {
    const query = numbers.map(id => `organizationFilter=${id}`).join('&');
    try {
      const res = await apiService.get<Organization[]>(
        { url: `${checklist.name}/${checklist.version}/${MUNICIPALITY_ID}/organizations?${query}` },
        user,
      );
      return res.data ?? [];
    } catch (e) {
      if (e?.status !== 404) {
        throw e;
      }
      return [];
    }
  };
  // 50 organizations per request keeps the URL short. Only a handful of read requests, so they can run at the same time.
  const chunks = await Promise.all(chunk(orgNumbers, 50).map(getChunk));
  return chunks.flat();
};

/**
 * Sets the communication channels for a department and every unit below it.
 *
 * The checklist API stores the channels per organization and does not look at parent units,
 * so each unit needs a row of its own. Existing rows are patched and missing rows are created
 * (without a template) when email is turned on. Units that already have the wanted value are
 * skipped, so the call can safely be repeated.
 *
 * The department itself is updated last and only if every unit below it succeeded. That way the
 * department never claims a state that is not true for all of its units.
 */
export const updateDepartmentCommunicationChannels = async (
  orgNumber: number,
  communicationChannels: CommunicationChannel[],
  user: ClientUser,
): Promise<CommunicationChannelsUpdateResult> => {
  const apiService = new ApiService();
  const company = APIS.find(api => api.name === 'company');
  const checklist = APIS.find(api => api.name === 'checklist');
  const organizationsUrl = `${checklist.name}/${checklist.version}/${MUNICIPALITY_ID}/organizations`;

  const orgTree = (
    await apiService.get<OrganizationTree>({ url: `${company.name}/${company.version}/${MUNICIPALITY_ID}/${orgNumber}/orgtree` }, user)
  ).data;
  if (!orgTree?.orgId) {
    throw new HttpException(404, 'Could not find organization');
  }
  // Level 2 is department level (förvaltning/bolag)
  if (orgTree.treeLevel !== 2) {
    throw new HttpException(400, 'Communication channels can only be set on department level');
  }

  const [department, ...descendants] = flattenOrgTree(orgTree);
  const existing = new Map<number, Organization>();
  (
    await getOrganizationsByNumbers(
      [department, ...descendants].map(org => org.orgId),
      user,
    )
  ).forEach(org => existing.set(org.organizationNumber, org));
  const createMissing = communicationChannels.includes(CommunicationChannel.EMAIL);

  const apply = async (org: OrganizationTree): Promise<void> => {
    const current = existing.get(org.orgId);
    if (current) {
      if (!hasSameChannels(current.communicationChannels, communicationChannels)) {
        await apiService.patch<Organization, OrganizationUpdateRequest>(
          { url: `${organizationsUrl}/${current.id}`, data: { communicationChannels } },
          user,
        );
      }
    } else if (createMissing) {
      // A unit without a row sends no email, so rows are only needed when email is turned on.
      await apiService.post<never, OrganizationCreateRequest>(
        {
          url: organizationsUrl,
          data: { organizationName: org.orgName || org.orgId.toString(), organizationNumber: org.orgId, communicationChannels },
        },
        user,
      );
    }
  };

  const failed: number[] = [];
  const applyAndCollect = (org: OrganizationTree) =>
    apply(org).catch(e => {
      logger.error(`Could not update communication channels for organization ${org.orgId}: ${e?.message}`);
      failed.push(org.orgId);
    });

  // At most 20 updates run at the same time, so a large department does not flood the checklist API.
  // Each worker takes the next unit as soon as it has finished one, so one slow unit does not hold the others back.
  let next = 0;
  const worker = (): Promise<void> => (next < descendants.length ? applyAndCollect(descendants[next++]).then(worker) : Promise.resolve());
  await Promise.all(Array.from({ length: Math.min(20, descendants.length) }, worker));

  if (failed.length === 0) {
    await applyAndCollect(department);
  }

  return { failed };
};

/** Finds the department (level 2) that a unit belongs to by walking up the organization tree. */
const getDepartmentNumber = async (orgNumber: number | undefined, user: ClientUser, levelsLeft = 10): Promise<number | undefined> => {
  // The tree is only a handful of levels deep. The limit is a guard against a loop in the data.
  if (!orgNumber || levelsLeft === 0) {
    return undefined;
  }
  const apiService = new ApiService();
  const company = APIS.find(api => api.name === 'company');
  const org = (await apiService.get<OrganizationTree>({ url: `${company.name}/${company.version}/${MUNICIPALITY_ID}/${orgNumber}/orgtree` }, user))
    .data;
  if (!org?.orgId || !org.treeLevel || org.treeLevel < 2) {
    return undefined;
  }
  return org.treeLevel === 2 ? org.orgId : getDepartmentNumber(org.parentId, user, levelsLeft - 1);
};

/**
 * The communication channels a new unit starts with. The department decides, so the unit gets
 * the department's value. Without a department value the unit starts without communication,
 * which is also the case when the lookup fails, so email is never turned on by mistake.
 */
export const getCommunicationChannelsForNewUnit = async (orgNumber: number, user: ClientUser): Promise<CommunicationChannel[]> => {
  try {
    const departmentNumber = await getDepartmentNumber(orgNumber, user);
    if (!departmentNumber || departmentNumber === orgNumber) {
      return [CommunicationChannel.NO_COMMUNICATION];
    }
    const department = await getOrganization(departmentNumber, user);
    return department?.communicationChannels?.length ? department.communicationChannels : [CommunicationChannel.NO_COMMUNICATION];
  } catch (e) {
    if (e?.status !== 404) {
      logger.error(`Could not get the department's communication channels for organization ${orgNumber}: ${e?.message}`);
    }
    return [CommunicationChannel.NO_COMMUNICATION];
  }
};

export const getOrganization = async (orgId: number, user: ClientUser) => {
  const apiService = new ApiService();
  const checklist = APIS.find(api => api.name === 'checklist');
  const data = await apiService.get<OrganizationApiResponse>(
    {
      url: `${checklist.name}/${checklist.version}/${MUNICIPALITY_ID}/organizations`,
      params: {
        organizationFilter: orgId,
      },
    },
    user,
  );
  if (data?.data?.[0]) {
    return data.data[0];
  } else {
    return undefined;
  }
};
