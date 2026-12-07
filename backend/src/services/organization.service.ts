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

/** Communication channels are set on department level (förvaltning/bolag) and copied to every unit below it. */
export const DEPARTMENT_TREE_LEVEL = 2;
const ORGANIZATION_FILTER_CHUNK_SIZE = 50;
const UPDATE_BATCH_SIZE = 10;

export interface CommunicationChannelsUpdateResult {
  organization?: Organization;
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
  const organizations: Organization[] = [];
  for (const numbers of chunk(orgNumbers, ORGANIZATION_FILTER_CHUNK_SIZE)) {
    const query = numbers.map(id => `organizationFilter=${id}`).join('&');
    try {
      const res = await apiService.get<Organization[]>(
        { url: `${checklist.name}/${checklist.version}/${MUNICIPALITY_ID}/organizations?${query}` },
        user,
      );
      organizations.push(...(res.data ?? []));
    } catch (e) {
      if (e?.status !== 404) {
        throw e;
      }
    }
  }
  return organizations;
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
  if (orgTree.treeLevel !== DEPARTMENT_TREE_LEVEL) {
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

  for (const batch of chunk(descendants, UPDATE_BATCH_SIZE)) {
    await Promise.all(batch.map(applyAndCollect));
  }
  if (failed.length === 0) {
    await applyAndCollect(department);
  }

  const organization = await getOrganization(orgNumber, user).catch(() => undefined);
  return { organization, failed };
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
