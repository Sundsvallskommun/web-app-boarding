'use client';

import {
  MailPostingInherited,
  MailPostingSwitch,
  useMailPostingToggle,
} from '@components/admin/mail-posting/mail-posting.component';
import { TemplateCard } from '@components/admin/template-card/template-card.component';
import LoaderFullScreen from '@components/loader/loader-fullscreen';
import { Template, User } from '@data-contracts/backend/data-contracts';
import AdminLayout from '@layouts/admin-layout/admin-layout.component';
import { useOrgTemplates, useOrgTreeStore } from '@services/organization-service';
import { createTemplate, useTemplate } from '@services/template-service/template-service';
import { useUserStore } from '@services/user-service/user-service';
import LucideIcon from '@sk-web-gui/lucide-icon';
import { Button } from '@sk-web-gui/react';
import { findDepartment } from '@utils/find-org-path';
import { useSnackbar } from '@utils/use-snackbar';
import { useRouter, useParams } from 'next/navigation';
import React, { useCallback, useEffect, useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useTranslation } from 'react-i18next';

const OrgTemplate: React.FC = () => {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useParams<{ orgid: string }>();
  const user = useUserStore(useShallow((s) => s.user));
  const orgid = params?.orgid || '';
  const toastMessage = useSnackbar();
  const { data: orgTree } = useOrgTreeStore();

  const { setData: setTemplateData } = useTemplate('');
  const { data, loaded, setCommunicationChannels } = useOrgTemplates(Number.parseInt(orgid, 10));

  useEffect(() => {
    setTemplateData(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orgid]);

  const editable = useCallback(
    (orgId: string, user: User) => {
      const userHasOrgPermission =
        user.role === 'department_admin' && user.children.includes(Number.parseInt(orgid, 10));
      const userIsGlobalAdmin = user.role === 'global_admin';
      return userHasOrgPermission || userIsGlobalAdmin;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, user]
  );

  const currentTemplates: Template[] = useMemo(
    () => data?.checklists.filter((template) => ['CREATED', 'ACTIVE'].includes(template.lifeCycle)) || [],
    [data]
  );

  const onCreateTemplate = () => {
    createTemplate(orgid, orgTree, user)
      .then((res) => {
        if (res?.id) {
          router.push(`/admin/templates/${orgid}/${res.id}`);
        }
      })
      .catch((e) => {
        console.error('error', e);
        toastMessage({
          position: 'bottom',
          closeable: false,
          message: t('templates:create.error'),
          status: 'error',
        });
      });
  };

  // Mail posting is decided on department level and applies to every unit below it.
  const orgNumber = Number.parseInt(orgid, 10);
  const department = useMemo(() => findDepartment(Object.values(orgTree), orgNumber), [orgTree, orgNumber]);
  const isDepartment = department?.orgId === orgNumber;
  const mailPostingToggle = useMailPostingToggle(data, setCommunicationChannels);
  // Data that belongs to another organization is never shown
  const organization = data?.organizationNumber === orgNumber ? data : undefined;

  return (
    <AdminLayout
      title={`${t('templates:templates_for_org', { org: data?.organizationName })} - ${t('common:title')} - ${t('common:admin')}`}
      postTitle={t('templates:templates_for_org', { org: data?.organizationName })}
      headerTitle={`${t('common:title')} - ${t('common:admin')}`}
    >
      {organization ?
        <div className="my-40">
          <div className="pt-40">
            <h2 className="text-h2-sm md:text-h2-md xl:text-h2-lg mb-40">{organization.organizationName}</h2>
            {loaded && (
              <div className="flex flex-wrap">
                {currentTemplates.length > 0 ?
                  currentTemplates
                    .toSorted((a, b) => b.version - a.version)
                    .map((template) => <TemplateCard orgId={orgid} template={template} key={template.id} />)
                : <div>
                    <p>{t('templates:no_org_template', { org: organization.organizationName })}</p>
                    {editable(orgid, user) ?
                      <Button
                        className="mt-40"
                        data-cy={`create-template-button`}
                        leftIcon={<LucideIcon name="plus" />}
                        onClick={onCreateTemplate}
                      >
                        {t('templates:create.title')}
                      </Button>
                    : null}
                  </div>
                }
              </div>
            )}
          </div>
          {isDepartment && editable(orgid, user) && (
            <MailPostingSwitch organizationName={organization.organizationName} toggle={mailPostingToggle} />
          )}
          {department && !isDepartment && <MailPostingInherited organization={organization} department={department} />}
        </div>
      : <LoaderFullScreen />}
    </AdminLayout>
  );
};

export default OrgTemplate;
