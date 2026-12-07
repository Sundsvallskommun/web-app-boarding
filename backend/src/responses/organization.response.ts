import { Checklist, CommunicationChannel, Organization as OrganizationType } from '@/data-contracts/checklist/data-contracts';
import { OrganizationTree } from '@/data-contracts/company/data-contracts';
import ApiResponse from '@/interfaces/api-service.interface';
import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsDateString, IsEnum, IsInt, IsOptional, IsString, ValidateNested } from 'class-validator';
import { Template } from './template.response';
import { Organization } from './checklist.response';

export class OrgTree implements OrganizationTree {
  @IsInt()
  orgId?: number;
  @IsInt()
  treeLevel?: number;
  @IsString()
  @IsOptional()
  orgName?: string | null;
  @IsInt()
  parentId?: number;
  @IsOptional()
  @IsBoolean()
  isLeafLevel?: boolean;
  @IsInt()
  @IsOptional()
  companyId?: number;
  @IsString()
  @IsOptional()
  responsibilityCode?: string | null;
  @IsString()
  @IsOptional()
  responsibilityList?: string | null;
  @ValidateNested({ each: true })
  @Type(() => OrgTree)
  @IsOptional()
  organizations?: OrgTree[] | null;
}
export class OrgTemplate implements OrganizationType {
  @IsString()
  id?: string;
  @IsString()
  organizationName?: string;
  @IsInt()
  organizationNumber?: number;
  @ValidateNested({ each: true })
  @Type(() => Template)
  checklists?: Checklist[];
  @IsEnum(CommunicationChannel, { each: true })
  @IsArray()
  communicationChannels?: CommunicationChannel[];
  @IsDateString()
  created?: string;
  @IsDateString()
  updated?: string;
}

export class OrgTreeApiResponse implements ApiResponse<OrgTree> {
  @ValidateNested()
  @Type(() => OrgTree)
  data: OrgTree;
  @IsString()
  message: string;
}

export class OrganizationApiResponse implements ApiResponse<OrgTemplate[]> {
  @ValidateNested()
  @Type(() => OrgTemplate)
  data: OrgTemplate[];
  @IsString()
  message: string;
}

export class OrganizationsApiResponse implements ApiResponse<OrganizationType[]> {
  @ValidateNested({ each: true })
  @Type(() => Organization)
  data: Organization[];
  @IsString()
  message: string;
}

export class CommunicationChannelsUpdate {
  @ValidateNested()
  @Type(() => Organization)
  @IsOptional()
  organization?: OrganizationType;
  @IsInt({ each: true })
  @IsArray()
  failed: number[];
}

export class CommunicationChannelsApiResponse implements ApiResponse<CommunicationChannelsUpdate> {
  @ValidateNested()
  @Type(() => CommunicationChannelsUpdate)
  data: CommunicationChannelsUpdate;
  @IsString()
  message: string;
}

export class OrgTemplateApiResponse implements ApiResponse<OrgTemplate> {
  @ValidateNested()
  @Type(() => OrgTemplate)
  data: OrgTemplate;
  @IsString()
  message: string;
}
